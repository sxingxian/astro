import { WorkerEntrypoint } from "cloudflare:workers";
import { DrawError } from "@astro/app-core/draw/errors";
import { forgetPartnerPerson, getReading, pick, startPartnerDraw, type Actor } from "@astro/app-core/draw/service";
import { drawnCards } from "@astro/app-core/paid/cards";
import type { AnyDb } from "@astro/db";
import { isTimeZone } from "@astro/draw";
import { getSettings } from "@astro/server";
import { z } from "zod";
import { httpDb } from "./context";
import { checkEnv, type RawEnv } from "./env";

/**
 * Tarot for a partner's Telegram bots (Metadosi, 9 Dec). Reached only through a Cloudflare service binding to this
 * entrypoint: it has no address on the internet. Every call is also signed with the partner's key (HMAC-SHA256 over
 * the time, a nonce, the method and its arguments) and refused after 60 seconds, so a binding added by mistake to
 * another Worker can't use it either. Every method is safe to repeat.
 *
 * The partner never sends who a person is: only `<partner>:<uuid>`, a random id it keeps per person and bot.
 */

export const PARTNER = "metadosi";
const MAX_SKEW_MS = 60_000;

const Subject = z.uuid();
const Zone = z.string().max(64).refine(isTimeZone);
const Args = {
  status: z.object({}).strict(),
  startDraw: z.object({ person: Subject, spread: z.enum(["one", "three"]), timeZone: Zone, deck: z.enum(["astro", "astro_marseille"]) }).strict(),
  pick: z.object({ person: Subject, sessionId: z.uuid(), stage: z.enum(["single", "majors", "minors"]), positions: z.array(z.number().int().min(0).max(79)).min(1).max(3) }).strict(),
  getReading: z.object({ person: Subject, sessionId: z.uuid() }).strict(),
  forgetPerson: z.object({ person: Subject }).strict()
} as const;
export type Method = keyof typeof Args;

export const Envelope = z
  .object({
    method: z.enum(Object.keys(Args) as [Method, ...Method[]]),
    args: z.record(z.string(), z.unknown()),
    ts: z.number().int(),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
    sig: z.string().regex(/^[0-9a-f]{64}$/)
  })
  .strict();
export type Envelope = z.infer<typeof Envelope>;

export type PartnerError = "unauthorized" | "off" | "maintenance" | "bad_request" | "rate_limited" | DrawError["code"] | "server_error";
export type PartnerResult<T = unknown> = { ok: true; data: T } | { ok: false; error: PartnerError; details?: Record<string, string | boolean> };

/** What a signature covers. The arguments are signed as the partner serialised them, so nothing can be reordered. */
export const signedText = (e: Pick<Envelope, "ts" | "nonce" | "method" | "args">) => `${e.ts}.${e.nonce}.${e.method}.${JSON.stringify(e.args)}`;

const hexBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((b) => parseInt(b, 16)));
const keyOf = (hex: string) => crypto.subtle.importKey("raw", hexBytes(hex), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

/** The signature for an envelope (the partner's side does the same; tests use it). */
export async function sign(keyHex: string, e: Pick<Envelope, "ts" | "nonce" | "method" | "args">): Promise<string> {
  const mac = await crypto.subtle.sign("HMAC", await keyOf(keyHex), new TextEncoder().encode(signedText(e)));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Checks the signature (in constant time, by the platform) and the time window. */
export async function verify(keyHex: string, e: Envelope, now: number): Promise<boolean> {
  if (Math.abs(now - e.ts) > MAX_SKEW_MS) return false;
  return crypto.subtle.verify("HMAC", await keyOf(keyHex), hexBytes(e.sig), new TextEncoder().encode(signedText(e)));
}

export interface PartnerDeps {
  db: AnyDb;
  /** The partner's key: 64 hex characters, the same Worker secret on both sides. Missing: every call is refused. */
  key: string | undefined;
  now: () => number;
  /** Calls per partner per minute (a Workers rate limit binding); missing in tests. */
  limit?: (key: string) => Promise<boolean>;
  /** The app's address (APP_URL), for each card's picture under /cards (apps/web/scripts/render-cards.mjs). */
  appUrl?: string;
}

/** A drawn card's picture, as the app draws it: public, the same for everyone, never tied to a reading. */
export const cardImage = (appUrl: string, deck: string, cardId: string, reversed: boolean) =>
  `${appUrl.replace(/\/+$/, "")}/cards/${encodeURIComponent(deck)}/${encodeURIComponent(cardId)}${reversed ? "-r" : ""}.jpg`;

const HEX64 = /^[0-9a-f]{64}$/;

/** One signed call from the partner. Never throws: errors come back as codes, never with deck orders or salts. */
export async function handlePartnerCall(deps: PartnerDeps, input: unknown): Promise<PartnerResult> {
  const env = Envelope.safeParse(input);
  if (!env.success || !deps.key || !HEX64.test(deps.key)) return { ok: false, error: "unauthorized" };
  if (!(await verify(deps.key, env.data, deps.now()))) return { ok: false, error: "unauthorized" };
  if (deps.limit && !(await deps.limit(PARTNER))) return { ok: false, error: "rate_limited" };

  const { method } = env.data;
  const args = Args[method].safeParse(env.data.args);
  if (!args.success) return { ok: false, error: "bad_request" };

  try {
    const { maintenance_mode: paused, telegram_partner_on: on } = await getSettings(deps.db, ["maintenance_mode", "telegram_partner_on"] as const);
    if (method === "status") return { ok: true, data: { on, paused } };
    // Forgetting works even while switched off or paused: it only deletes.
    if (method === "forgetPerson") {
      const a = args.data as z.infer<typeof Args.forgetPerson>;
      return { ok: true, data: { deleted: await forgetPartnerPerson(deps.db, `${PARTNER}:${a.person}`) } };
    }
    if (!on) return { ok: false, error: "off" };
    if (paused) return { ok: false, error: "maintenance" };
    const now = new Date(deps.now());

    if (method === "startDraw") {
      const a = args.data as z.infer<typeof Args.startDraw>;
      const actor: Actor = { kind: "partner", subject: `${PARTNER}:${a.person}`, timeZone: a.timeZone };
      const r = await startPartnerDraw(deps.db, actor, a.spread, a.deck, now);
      // Positions already picked, and each stage's size and fingerprint: never a card that hasn't been picked.
      return { ok: true, data: { sessionId: r.sessionId, spread: r.spread, deck: r.deck, decks: r.decks.map((d) => ({ stage: d.stage, size: d.size, fingerprint: d.fingerprint, picks: d.picks })) } };
    }
    if (method === "pick") {
      const a = args.data as z.infer<typeof Args.pick>;
      const actor: Actor = { kind: "partner", subject: `${PARTNER}:${a.person}`, timeZone: "UTC" };
      return { ok: true, data: await pick(deps.db, actor, a.sessionId, a.stage, a.positions, now) };
    }
    // getReading: the reading with Astro's published meanings, and the shuffle's reveal once it's complete.
    const a = args.data as z.infer<typeof Args.getReading>;
    const actor: Actor = { kind: "partner", subject: `${PARTNER}:${a.person}`, timeZone: "UTC" };
    const r = await getReading(deps.db, actor, a.sessionId);
    const cards = r.status === "complete" && r.spread !== "season" ? await drawnCards(deps.db, r.sessionId, r.spread) : [];
    return {
      ok: true,
      data: {
        sessionId: r.sessionId,
        spread: r.spread,
        deck: r.deck,
        status: r.status,
        localDay: r.localDay,
        decks: r.decks.map((d) => ({ stage: d.stage, size: d.size, fingerprint: d.fingerprint, picks: d.picks })),
        cards: cards.map((c) => ({ ...c, image: deps.appUrl ? cardImage(deps.appUrl, r.deck, c.cardId, c.orientation === "reversed") : null })),
        reveal: r.reveal ?? null
      }
    };
  } catch (e) {
    if (e instanceof DrawError) return { ok: false, error: e.code, details: e.details };
    console.error("astro-api: partner call failed", method, e instanceof Error ? e.name : "error");
    return { ok: false, error: "server_error" };
  }
}

/** The service binding's entrypoint (wrangler: the partner's `services` binding names `entrypoint: "TarotPartner"`). */
export class TarotPartner extends WorkerEntrypoint<RawEnv> {
  async call(input: unknown): Promise<PartnerResult> {
    const env = checkEnv(this.env);
    if (!env) return { ok: false, error: "server_error" };
    const limiter = this.env.PARTNER_CALLS;
    return handlePartnerCall(
      {
        db: httpDb(env),
        key: this.env.PARTNER_METADOSI_KEY,
        now: Date.now,
        limit: limiter ? async (k) => (await limiter.limit({ key: k })).success : undefined,
        appUrl: env.APP_URL
      },
      input
    );
  }
}
