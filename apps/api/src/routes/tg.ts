import { saveSchema, toProfile, weightsFor } from "@astro/app-core/numbers";
import { isTimeZone, localDay } from "@astro/draw";
import { personalNumbers } from "@astro/numbers";
import { getSettings } from "@astro/server";
import { z } from "zod";
import type { App, C } from "../context";
import { fail, failure, sameOrigin } from "../mutate";
import { askPartner, PARTNER } from "../partner";

/**
 * Zi Wei Dou Shu and Numbers inside Telegram (Metadosi's bots, spec 2026-12-11 in the Metadosi project). The bot opens
 * `/tg/ziwei` or `/tg/numbers` as a Telegram Mini App. The page sends Telegram's launch data here, unread; Astro asks
 * Metadosi (service binding, signed) whether it is genuine and who it is, and gets back only the person's random
 * partner id. That id goes into a short session token kept in the page's memory (not a cookie: Telegram's web client
 * opens the page in a frame).
 *
 * Nothing about a Telegram person's birth is kept here: the Zi Wei chart is worked out on the phone, and Numbers works
 * out the day from the birth date sent with each request, then forgets it. Never logged.
 */

export const TG_SESSION_S = 30 * 60;
const FEATURES = ["ziwei", "numbers"] as const;
type Feature = (typeof FEATURES)[number];

const SessionBody = z.strictObject({
  bot: z.number().int().positive().max(2_147_483_647),
  feature: z.enum(FEATURES),
  initData: z.string().min(1).max(4096)
});
const Uuid = z.uuid();

const enc = new TextEncoder();
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (ch) => ch.charCodeAt(0));
const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((b) => parseInt(b, 16)));

/** A key of its own for session tokens, derived from the partner key so no new secret is needed. */
async function tokenKey(partnerKey: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", hexBytes(partnerKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = await crypto.subtle.sign("HMAC", base, enc.encode("astro tg session v1"));
  return crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export interface TgSession {
  person: string;
  feature: Feature;
  bot: number;
  exp: number;
}

export async function signSession(partnerKey: string, s: TgSession): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify({ p: s.person, f: s.feature, b: s.bot, e: s.exp })));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await tokenKey(partnerKey), enc.encode(body)));
  return `${body}.${b64u(mac)}`;
}

/** The session in a token, or null when it's forged, expired, for another page, or malformed. */
export async function readSession(partnerKey: string, token: string | undefined, feature: Feature, now: number): Promise<TgSession | null> {
  if (!token || token.length > 512) return null;
  const m = /^([A-Za-z0-9_-]{10,400})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return null;
  try {
    if (!(await crypto.subtle.verify("HMAC", await tokenKey(partnerKey), unb64u(m[2]!), enc.encode(m[1]!)))) return null;
    const v = JSON.parse(new TextDecoder().decode(unb64u(m[1]!))) as { p?: unknown; f?: unknown; b?: unknown; e?: unknown };
    if (!Uuid.safeParse(v.p).success || v.f !== feature || typeof v.b !== "number" || typeof v.e !== "number" || v.e * 1000 <= now) return null;
    return { person: v.p as string, feature, bot: v.b, exp: v.e };
  } catch {
    return null;
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
const partnerKeyOf = (c: C) => {
  const k = c.env?.PARTNER_METADOSI_KEY;
  return typeof k === "string" && HEX64.test(k) ? k : null;
};

/** Telegram pages are on only while Telegram readings, the feature and its keys are all on. */
async function featureOn(c: C, feature: Feature): Promise<boolean> {
  const env = c.get("env");
  if (feature === "ziwei" ? !env.ziweiKey : !env.numbersKey || !env.numbersSeed) return false;
  const s = await getSettings(c.get("db")(), ["telegram_partner_on", "ziwei_enabled", "numbers_enabled"] as const);
  return s.telegram_partner_on && (feature === "ziwei" ? s.ziwei_enabled : s.numbers_enabled);
}

async function limited(c: C): Promise<boolean> {
  const limiter = c.env?.PARTNER_CALLS;
  if (!limiter) return false;
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  return !(await limiter.limit({ key: `tg:${ip}` })).success;
}

const bearer = (c: C) => c.req.header("authorization")?.match(/^Bearer (\S+)$/)?.[1];

const NumbersBody = saveSchema.extend({ timeZone: z.string().max(64).refine(isTimeZone) }).strict();

export function tgRoutes(app: App) {
  /** Telegram's launch data in, a 30-minute session out (or why not). */
  app.post("/tg/session", async (c) => {
    try {
      if (!sameOrigin(c)) return fail(c, 403, "forbidden");
      if (await limited(c)) return fail(c, 429, "rate_limited");
      const key = partnerKeyOf(c);
      if (!key || !c.env?.METADOSI) return fail(c, 503, "not_connected");
      const body = SessionBody.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return fail(c, 400, "invalid_input");
      const { bot, feature, initData } = body.data;
      if (!(await featureOn(c, feature))) return fail(c, 404, "off");
      const res = await askPartner(c.env.METADOSI, key, "verifyLaunch", { bot, feature, initData });
      if (!res || res.ok !== true) {
        const code = res?.error === "off" ? "off" : res?.error === "unauthorized" || res?.error === "bad_request" ? "unauthorized" : "server_error";
        return fail(c, code === "off" ? 404 : code === "unauthorized" ? 401 : 502, code);
      }
      const data = res.data as { person?: unknown; lang?: unknown } | undefined;
      const person = Uuid.safeParse(data?.person);
      if (!person.success) return fail(c, 502, "server_error");
      const exp = Math.floor(c.get("now")() / 1000) + TG_SESSION_S;
      const token = await signSession(key, { person: person.data, feature, bot, exp });
      return c.json({ token, expiresAt: new Date(exp * 1000).toISOString(), lang: typeof data?.lang === "string" ? data.lang.slice(0, 16) : null });
    } catch (e) {
      console.error("astro-api: tg session failed", e instanceof Error ? e.name : "error");
      return fail(c, 500, "server_error");
    }
  });

  /**
   * The free Numbers view for a Telegram person: the number of the day and the free pick. The birth details come with
   * the request and are used only to work out today's numbers; nothing is stored.
   */
  app.post("/tg/numbers/today", async (c) => {
    try {
      if (!sameOrigin(c)) return fail(c, 403, "forbidden");
      if (await limited(c)) return fail(c, 429, "rate_limited");
      const key = partnerKeyOf(c);
      if (!key) return fail(c, 503, "not_connected");
      const now = c.get("now")();
      const session = await readSession(key, bearer(c), "numbers", now);
      if (!session) return fail(c, 401, "session_expired");
      if (!(await featureOn(c, "numbers"))) return fail(c, 404, "off");
      const body = NumbersBody.parse(await c.req.json().catch(() => null));
      const today = localDay(new Date(now), body.timeZone);
      if (body.birth > today) return fail(c, 400, "invalid_input");
      const weights = await weightsFor(c.get("db")(), today, body.timeZone);
      const day = await personalNumbers({ userId: `${PARTNER}:${session.person}`, profile: toProfile(body), today, key: c.get("env").numbersSeed!, weights: weights.personal });
      // Free (owner, 10 Dec): the number of the day and the #5 of each list, nothing else.
      const four = day.fourDigit[4]!;
      const set = day.sets[4]!;
      c.header("cache-control", "no-store");
      return c.json({ version: day.version, date: day.date, numberOfTheDay: day.numberOfTheDay, personalDay: day.core.personalDay, freePick: { fourDigit: four.value, set: { main: set.main, extra: set.extra } } });
    } catch (e) {
      return failure(c, e);
    }
  });
}
