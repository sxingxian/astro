import { WorkerEntrypoint } from "cloudflare:workers";
import { DrawError } from "@astro/app-core/draw/errors";
import { forgetPartnerPerson, getReading, pick, startPartnerDraw, type Actor } from "@astro/app-core/draw/service";
import { drawnCards } from "@astro/app-core/paid/cards";
import { forgetPartnerOrders, insightStatus, orderInsight, partnerCardsPicked, payPartnerZiwei, PARTNER_QUESTION_MAX, quoteInsight, type InsightRefusal } from "@astro/app-core/paid/partner";
import type { Send } from "@astro/app-core/paid/types";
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
/** Metadosi's id for one use of a card-bought reading. Stars charges never look like this. */
const CREDIT_CHARGE = /^mdc_[A-Za-z0-9_-]{43}$/;
const Zone = z.string().max(64).refine(isTimeZone);
const Question = z.string().trim().min(1).max(PARTNER_QUESTION_MAX);
const Args = {
  status: z.object({}).strict(),
  startDraw: z.object({ person: Subject, spread: z.enum(["one", "three"]), timeZone: Zone, deck: z.enum(["astro", "astro_marseille"]) }).strict(),
  pick: z.object({ person: Subject, sessionId: z.uuid(), stage: z.enum(["single", "majors", "minors"]), positions: z.array(z.number().int().min(0).max(79)).min(1).max(3) }).strict(),
  getReading: z.object({ person: Subject, sessionId: z.uuid() }).strict(),
  forgetPerson: z.object({ person: Subject }).strict(),
  // Paid reading (spec 2026-12-10, revised): quote before the partner takes payment, order once paid (idempotent on
  // the Telegram Stars charge id; Astro shuffles a paid draw the person then picks), then the outcome, which the
  // partner fetches when told (insightDone) or asked.
  quoteInsight: z.object({ person: Subject, question: Question }).strict(),
  orderInsight: z
    .object({
      person: Subject,
      spread: z.enum(["one", "three"]),
      question: Question,
      charge: z.string().regex(/^[\x21-\x7e]{1,255}$/),
      // Paid in Stars (the Telegram charge id), or with a reading bought from Metadosi by card: `credit` is that
      // reading's share of the pack price in cents (SGD in Singapore, USD elsewhere, as the pack was bought), and the
      // charge is Metadosi's credit-use id (mdc_…).
      stars: z.number().int().min(1).max(100_000).optional(),
      credit: z.object({ currency: z.enum(["sgd", "usd"]), minor: z.number().int().min(1).max(100_000) }).strict().optional(),
      deck: z.enum(["astro", "astro_marseille"]),
      timeZone: Zone
    })
    .strict()
    .refine((a) => (a.stars === undefined) !== (a.credit === undefined), "pay one way")
    .refine((a) => (a.credit !== undefined) === CREDIT_CHARGE.test(a.charge), "credit charge"),
  insightStatus: z.object({ person: Subject, orderId: z.uuid() }).strict(),
  // A Zi Wei AI reading (Metadosi step 3): the order was made from Astro's page in Telegram (routes/tg.ts) with the
  // chart; the partner says it's paid, and it goes to writing. The outcome comes back like a tarot one (insightStatus).
  payZiwei: z.object({ person: Subject, orderId: z.uuid(), charge: z.string().regex(/^[\x21-\x7e]{1,255}$/), stars: z.number().int().min(1).max(100_000) }).strict()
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

export type PartnerError = "unauthorized" | "off" | "maintenance" | "bad_request" | "rate_limited" | DrawError["code"] | InsightRefusal | "server_error";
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
  /** The paid readings queue; missing while paid readings aren't set up, and then insights aren't offered. */
  send?: Send;
  /** Whether this Worker has the keys Zi Wei and Numbers need (the portal switches are read here). */
  keys?: { ziwei: boolean; numbers: boolean };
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
    const { maintenance_mode: paused, telegram_partner_on: on, ziwei_enabled: zw, numbers_enabled: nb } = await getSettings(deps.db, ["maintenance_mode", "telegram_partner_on", "ziwei_enabled", "numbers_enabled"] as const);
    // Zi Wei and Numbers open as pages in Telegram (routes/tg.ts); the partner only needs to know whether they're on.
    if (method === "status") return { ok: true, data: { on, paused, insights: !!deps.send, ziwei: zw && !!deps.keys?.ziwei, numbers: nb && !!deps.keys?.numbers } };
    // Forgetting works even while switched off or paused: it only deletes.
    if (method === "forgetPerson") {
      const a = args.data as z.infer<typeof Args.forgetPerson>;
      const subject = `${PARTNER}:${a.person}`;
      // Paid orders stay as payment records, without their question and insight (spec 2026-12-10 §5).
      const [deleted] = await Promise.all([forgetPartnerPerson(deps.db, subject), forgetPartnerOrders(deps.db, subject)]);
      return { ok: true, data: { deleted } };
    }
    // An order's outcome can always be fetched, even while switched off or paused: it may be owed a refund.
    if (method === "insightStatus") {
      const a = args.data as z.infer<typeof Args.insightStatus>;
      const r = await insightStatus(deps.db, `${PARTNER}:${a.person}`, a.orderId);
      return r ? { ok: true, data: r } : { ok: false, error: "not_found" };
    }
    // A paid Zi Wei order is accepted even if switched off or paused meanwhile: the person has paid, and if it can't be
    // written the usual refund follows. Refused (so the partner refunds) only when there's no order for this payment.
    if (method === "payZiwei") {
      if (!deps.send) return { ok: false, error: "paused" };
      const a = args.data as z.infer<typeof Args.payZiwei>;
      const r = await payPartnerZiwei(deps.db, deps.send, `${PARTNER}:${a.person}`, a, new Date(deps.now()));
      return r.ok ? { ok: true, data: { orderId: a.orderId, status: r.status } } : { ok: false, error: r.refused };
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
      const out = await pick(deps.db, actor, a.sessionId, a.stage, a.positions, now);
      // The last pick of a paid reading starts its writing (a repeated last pick starts it once).
      if (out.status === "complete" && deps.send) await partnerCardsPicked(deps.db, deps.send, actor.subject, a.sessionId, now);
      return { ok: true, data: out };
    }
    if (method === "quoteInsight" || method === "orderInsight") {
      if (!deps.send) return { ok: false, error: "paused" };
      const a = args.data as z.infer<typeof Args.orderInsight>;
      const subject = `${PARTNER}:${a.person}`;
      if (method === "quoteInsight") {
        const q = await quoteInsight(deps.db, subject, a.question.trim(), now);
        return q.ok ? { ok: true, data: {} } : { ok: false, error: q.refused };
      }
      const paid = a.credit ? { currency: a.credit.currency, minor: a.credit.minor } : { currency: "xtr" as const, minor: a.stars! };
      const o = await orderInsight(deps.db, subject, { spread: a.spread, question: a.question, charge: a.charge, paid, deck: a.deck, timeZone: a.timeZone }, now);
      return o.ok ? { ok: true, data: { orderId: o.orderId, sessionId: o.sessionId, status: o.status } } : { ok: false, error: o.refused };
    }
    // getReading: the reading with Astro's published meanings, and the shuffle's reveal once it's complete.
    const a = args.data as z.infer<typeof Args.getReading>;
    const actor: Actor = { kind: "partner", subject: `${PARTNER}:${a.person}`, timeZone: "UTC" };
    const r = await getReading(deps.db, actor, a.sessionId);
    // Partners only ever have tarot readings (an oracle spread is refused for them).
    const cards = r.status === "complete" && (r.spread === "one" || r.spread === "three") ? await drawnCards(deps.db, r.sessionId, r.spread) : [];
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

/**
 * Tells Metadosi that one of its orders is ready or refunded, through its `AstroEvents` entrypoint and signed the same
 * way as its calls here (method `insightDone`). Only the order's id goes: Metadosi fetches the outcome with
 * `insightStatus`. True once Metadosi answers ok; otherwise the sweep tells it again.
 */
export function partnerTeller(binding: RawEnv["METADOSI"], key: string | undefined): ((orderId: string) => Promise<boolean>) | undefined {
  if (!binding || !key || !HEX64.test(key)) return undefined;
  return async (orderId) => (await askPartner(binding, key, "insightDone", { orderId }))?.ok === true;
}

/**
 * One signed call to Metadosi's `AstroEvents` (the same envelope as its calls here). Returns its answer as it came, or
 * null when the link isn't set up; the caller checks the shape. May throw if the binding does.
 */
export async function askPartner(binding: RawEnv["METADOSI"], key: string | undefined, method: string, args: Record<string, unknown>): Promise<{ ok?: unknown; error?: unknown; data?: unknown } | null> {
  if (!binding || !key || !HEX64.test(key)) return null;
  const base = { method, args, ts: Date.now(), nonce: crypto.randomUUID().replaceAll("-", "") };
  const res = await binding.call({ ...base, sig: await sign(key, base as Pick<Envelope, "ts" | "nonce" | "method" | "args">) });
  return res && typeof res === "object" ? (res as { ok?: unknown; error?: unknown; data?: unknown }) : null;
}

/** The service binding's entrypoint (wrangler: the partner's `services` binding names `entrypoint: "TarotPartner"`). */
export class TarotPartner extends WorkerEntrypoint<RawEnv> {
  async call(input: unknown): Promise<PartnerResult> {
    const env = checkEnv(this.env);
    if (!env) return { ok: false, error: "server_error" };
    const limiter = this.env.PARTNER_CALLS;
    // Insights run on the paid readings queue, which exists only once paid readings are set up.
    const readings = env.paid?.readings;
    return handlePartnerCall(
      {
        db: httpDb(env),
        key: this.env.PARTNER_METADOSI_KEY,
        now: Date.now,
        limit: limiter ? async (k) => (await limiter.limit({ key: k })).success : undefined,
        appUrl: env.APP_URL,
        send: readings ? async (m, opts) => void (await readings.send(m, opts)) : undefined,
        keys: { ziwei: Boolean(env.ziweiKey), numbers: Boolean(env.numbersKey && env.numbersSeed) }
      },
      input
    );
  }
}
