import { saveSchema, toProfile, weightsFor } from "@astro/app-core/numbers";
import { isTimeZone, localDay } from "@astro/draw";
import { createPartnerZiwei, quoteZiwei } from "@astro/app-core/paid/partner";
import { sealSnapshot, timingSchema } from "@astro/app-core/paid/ziwei";
import { dayLeanOnWith } from "@astro/meanings/ziwei-day";
import { chartProblems, MAX_CHART_JSON, type ZiweiChart } from "@astro/ziwei";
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
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const Stars = z.number().int().min(1).max(10_000).nullable();
/** Metadosi's launch answer: the person, and their Daily pass and its prices (null: not for sale to them). */
const LaunchAnswer = z.object({
  person: z.uuid(),
  lang: z.string().max(16).nullable().optional(),
  pass: z.object({ endsOn: z.string().regex(DAY), daysLeft: z.number().int().min(1).max(10_000) }).nullable().optional(),
  prices: z.object({ 14: Stars, 30: Stars }).optional(),
  readings: z.object({ decade: Stars, year: Stars, question: Stars }).optional()
});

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
  /** The last day of the person's Daily pass (Metadosi's answer at launch), or null. */
  passUntil: string | null;
}

export async function signSession(partnerKey: string, s: TgSession): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify({ p: s.person, f: s.feature, b: s.bot, e: s.exp, u: s.passUntil })));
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
    const v = JSON.parse(new TextDecoder().decode(unb64u(m[1]!))) as { p?: unknown; f?: unknown; b?: unknown; e?: unknown; u?: unknown };
    if (!Uuid.safeParse(v.p).success || v.f !== feature || typeof v.b !== "number" || typeof v.e !== "number" || v.e * 1000 <= now) return null;
    return { person: v.p as string, feature, bot: v.b, exp: v.e, passUntil: typeof v.u === "string" && DAY.test(v.u) ? v.u : null };
  } catch {
    return null;
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
/** The only links Telegram opens as a payment sheet inside a Mini App. */
const INVOICE_LINK = /^https:\/\/t\.me\/(?:\$|invoice\/)[A-Za-z0-9_-]{1,128}$/;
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
const InvoiceBody = SessionBody.extend({ days: z.union([z.literal(14), z.literal(30)]) });
const OrderBody = SessionBody.omit({ feature: true }).extend({
  scope: z.enum(["decade", "year", "question"]),
  question: z.string().max(280),
  chart: z.unknown(),
  timing: timingSchema,
  timeZone: z.string().max(64).refine(isTimeZone),
  locale: z.enum(["en", "zh"])
}).strict();
const DayBody = z.strictObject({ timeZone: z.string().max(64).refine(isTimeZone), locale: z.enum(["en", "zh"]) });

/** The session's pass, if it covers `today` (the page's local date): its last day and the days left, today included. */
export function passOn(s: TgSession, today: string): { endsOn: string; daysLeft: number } | null {
  if (!s.passUntil || s.passUntil < today) return null;
  return { endsOn: s.passUntil, daysLeft: Math.round((Date.parse(s.passUntil) - Date.parse(today)) / 86_400_000) + 1 };
}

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
      const answer = LaunchAnswer.safeParse(res.data);
      if (!answer.success) return fail(c, 502, "server_error");
      const { person, lang, pass, prices, readings } = answer.data;
      const exp = Math.floor(c.get("now")() / 1000) + TG_SESSION_S;
      const token = await signSession(key, { person, feature, bot, exp, passUntil: pass?.endsOn ?? null });
      c.header("cache-control", "no-store");
      return c.json({ token, expiresAt: new Date(exp * 1000).toISOString(), lang: lang ?? null, pass: pass ?? null, prices: prices ?? { 14: null, 30: null }, readings: readings ?? { decade: null, year: null, question: null } });
    } catch (e) {
      console.error("astro-api: tg session failed", e instanceof Error ? e.name : "error");
      return fail(c, 500, "server_error");
    }
  });

  /**
   * A Daily pass for Stars: the page's launch data goes to Metadosi again (`passInvoice`), which checks it like a launch
   * and answers with a Telegram invoice link at the bot's price. The page opens it as Telegram's own payment sheet.
   */
  app.post("/tg/pass/invoice", async (c) => {
    try {
      if (!sameOrigin(c)) return fail(c, 403, "forbidden");
      if (await limited(c)) return fail(c, 429, "rate_limited");
      const key = partnerKeyOf(c);
      if (!key || !c.env?.METADOSI) return fail(c, 503, "not_connected");
      const body = InvoiceBody.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return fail(c, 400, "invalid_input");
      const { bot, feature, initData, days } = body.data;
      const session = await readSession(key, bearer(c), feature, c.get("now")());
      if (!session || session.bot !== bot) return fail(c, 401, "session_expired");
      if (!(await featureOn(c, feature))) return fail(c, 404, "off");
      const res = await askPartner(c.env.METADOSI, key, "passInvoice", { bot, feature, initData, days });
      const link = (res?.data as { link?: unknown } | undefined)?.link;
      if (res?.ok === true && typeof link === "string" && INVOICE_LINK.test(link)) return c.json({ link });
      const code = res?.error === "unauthorized" || res?.error === "bad_request" ? "session_expired" : res?.error === "not_for_sale" || res?.error === "off" ? "paused" : res?.error === "rate_limited" ? "rate_limited" : "server_error";
      return fail(c, code === "session_expired" ? 401 : code === "paused" ? 409 : code === "rate_limited" ? 429 : 502, code);
    } catch (e) {
      console.error("astro-api: tg invoice failed", e instanceof Error ? e.name : "error");
      return fail(c, 500, "server_error");
    }
  });

  /** The Zi Wei daily insight's Lean on lines, with a Daily pass. The chart stays on the phone: only the lines come here. */
  app.post("/tg/ziwei/day", async (c) => {
    try {
      if (!sameOrigin(c)) return fail(c, 403, "forbidden");
      if (await limited(c)) return fail(c, 429, "rate_limited");
      const key = partnerKeyOf(c);
      if (!key) return fail(c, 503, "not_connected");
      const now = c.get("now")();
      const session = await readSession(key, bearer(c), "ziwei", now);
      if (!session) return fail(c, 401, "session_expired");
      if (!(await featureOn(c, "ziwei"))) return fail(c, 404, "off");
      const body = DayBody.parse(await c.req.json().catch(() => null));
      const pass = passOn(session, localDay(new Date(now), body.timeZone));
      if (!pass) return fail(c, 402, "no_pass");
      c.header("cache-control", "no-store");
      return c.json({ lines: dayLeanOnWith(body.locale), endsOn: pass.endsOn });
    } catch (e) {
      return failure(c, e);
    }
  });

  /**
   * A Zi Wei AI reading for Stars (Metadosi step 3): the chart and today's timing from the phone, the scope and a
   * question. Checked here first (chart shape, safety screen, on sale, limits); then Metadosi checks the launch data
   * again and makes the Stars invoice at the bot's price (`ziweiInvoice`); then the order waits here, sealed, for the
   * payment (`payZiwei`). The reading is written and checked as in the app, and Metadosi sends it in the chat.
   */
  app.post("/tg/ziwei/order", async (c) => {
    try {
      if (!sameOrigin(c)) return fail(c, 403, "forbidden");
      if (await limited(c)) return fail(c, 429, "rate_limited");
      const key = partnerKeyOf(c);
      const env = c.get("env");
      if (!key || !c.env?.METADOSI || !env.ziweiKey) return fail(c, 503, "not_connected");
      const body = OrderBody.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return fail(c, 400, "invalid_input");
      const { bot, initData, scope, question, chart, timing, timeZone, locale } = body.data;
      const now = new Date(c.get("now")());
      const session = await readSession(key, bearer(c), "ziwei", now.getTime());
      if (!session || session.bot !== bot) return fail(c, 401, "session_expired");
      if (!(await featureOn(c, "ziwei"))) return fail(c, 404, "off");
      const today = localDay(now, timeZone);
      if (JSON.stringify(chart ?? null).length > MAX_CHART_JSON || chartProblems(chart, today).length) return fail(c, 400, "invalid_chart");
      if (!env.paid) return fail(c, 409, "paused");
      const db = c.get("db")();
      const subject = `${PARTNER}:${session.person}`;
      const quote = await quoteZiwei(db, subject, scope, question, now);
      if (!quote.ok) return fail(c, quote.refused === "support" ? 422 : 409, quote.refused);
      const orderId = crypto.randomUUID();
      const res = await askPartner(c.env.METADOSI, key, "ziweiInvoice", { bot, feature: "ziwei", initData, scope, orderId });
      const data = res?.data as { link?: unknown; stars?: unknown } | undefined;
      if (res?.ok !== true || typeof data?.link !== "string" || !INVOICE_LINK.test(data.link) || typeof data.stars !== "number" || !Number.isInteger(data.stars) || data.stars < 1 || data.stars > 10_000) {
        const code = res?.error === "unauthorized" || res?.error === "bad_request" ? "session_expired" : res?.error === "not_for_sale" || res?.error === "off" ? "paused" : res?.error === "limit" || res?.error === "rate_limited" ? "limit" : "server_error";
        return fail(c, code === "session_expired" ? 401 : code === "server_error" ? 502 : 409, code);
      }
      const sealed = await sealSnapshot(env.ziweiKey, orderId, { chart: chart as ZiweiChart, timing, asOf: today });
      await createPartnerZiwei(db, subject, { orderId, scope, question, sealed, stars: data.stars, timeZone, locale }, now);
      c.header("cache-control", "no-store");
      return c.json({ link: data.link });
    } catch (e) {
      console.error("astro-api: tg ziwei order failed", e instanceof Error ? e.name : "error");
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
      c.header("cache-control", "no-store");
      // With a Daily pass (Metadosi's, checked at launch): everything the pass opens for today, worked out, not kept.
      const pass = passOn(session, today);
      if (pass) return c.json({ pass, ...day });
      // Free (owner, 10 Dec): the number of the day and the #5 of each list, nothing else.
      const four = day.fourDigit[4]!;
      const set = day.sets[4]!;
      return c.json({ version: day.version, date: day.date, numberOfTheDay: day.numberOfTheDay, personalDay: day.core.personalDay, freePick: { fourDigit: four.value, set: { main: set.main, extra: set.extra } } });
    } catch (e) {
      return failure(c, e);
    }
  });
}
