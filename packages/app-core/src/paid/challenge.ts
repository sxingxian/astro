import { and, asc, eq, gte, inArray, isNotNull, isNull, lt, schema, sql, type AnyDb, type SQL } from "@astro/db";
import type { StripeMode } from "@astro/db/schema";
import { createCheckoutSession, createRefund, expireCheckoutSession, getSetting, retrieveCheckoutSession, StripeError } from "@astro/server";
import { drawnCards, drawnGuidance, isOwnDeck } from "./cards";
import type { PipelineDeps } from "./pipeline";
import { challengePrompt, challengeRevisePrompt, checker1Prompt, checker2Prompt } from "./prompts";
import { parseCheck, parseDraft, type Draft } from "./replies";
import { aiReady, call, choose, coolDown, failedTry, MAX_TRIES, nextTry, serviceRow, type Role, type Services } from "./services";
import { isStaff, type PaidSession } from "./checkout";
import type { Send, SendMany, StepMessage, StripeFor } from "./types";

/**
 * "Challenge this reading" (Plan 5 Part 3): at most one per AI reading. It runs the reading's writer and two checkers
 * (one call per queue step), with the original reading as context. The portal makes it free, paid or off; a request
 * already made finishes whatever the portal changes later.
 */

export type ChallengeStatus = (typeof schema.CHALLENGE_STATUSES)[number];
type Row = typeof schema.readingChallenge.$inferSelect;
type Checks = Partial<Record<"check_1" | "check_2", { pass: boolean; issues: string[] }>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A free challenge that couldn't be written may be asked once more, after this long. */
const RETRY_MS = 60 * 60_000;
const ROLE_OF: Record<"write" | "revise" | "check_1" | "check_2", Role> = { write: "writer", revise: "writer", check_1: "checker_1", check_2: "checker_2" };

/** What the reading page shows about challenges. `offer` is the button: free, paid, paused (no AI right now) or none. */
export interface ChallengeView {
  offer: "free" | "paid" | "paused" | null;
  status: ChallengeStatus | null;
  draft: Draft | null;
  price: number | null;
  /** A free challenge that failed once: when it may be asked again. */
  retryAt: string | null;
}

/** When a failed free challenge may be asked again, or null when it can't be (paid, already retried, not failed). */
function retryAt(c: Row | undefined): Date | null {
  return c && c.status === "failed" && c.amountMinor === null && c.attempts < 2 && c.failedAt ? new Date(c.failedAt.getTime() + RETRY_MS) : null;
}

const challengeRow = async (db: AnyDb, readingId: string) => (await db.select().from(schema.readingChallenge).where(eq(schema.readingChallenge.paidReadingId, readingId)))[0];

type ReadingRef = { id: string; userId: string; kind: "ai" | "reader"; status: string; spread: "one" | "three" | "celtic" | null; currency: "sgd" | "usd" };

/** The challenge price for a reading: its spread and currency, in the current Stripe mode (test mode: staff only). */
async function challengePrice(db: AnyDb, r: ReadingRef): Promise<{ amount: number; priceId: string; mode: StripeMode } | null> {
  const mode = await getSetting(db, "stripe_mode");
  if (mode === "test" && !(await isStaff(db, r.userId))) return null;
  const p = schema.price;
  const [row] = await db
    .select({ amount: p.amountMinor, priceId: p.stripePriceId })
    .from(p)
    .where(and(eq(p.product, "challenge"), eq(p.spread, r.spread ?? "one"), eq(p.currency, r.currency), eq(p.mode, mode), isNotNull(p.stripePriceId)));
  return row && row.amount !== null && row.priceId ? { amount: row.amount, priceId: row.priceId, mode } : null;
}

/** No challenge yet, or only a checkout that wasn't paid: a new request may start. */
const isOpen = (c: Row | undefined) => !c || c.status === "expired" || c.status === "awaiting_payment";

/** The challenge part of a reading's view: only for ready AI readings. */
export async function challengeView(db: AnyDb, reading: ReadingRef, now: Date): Promise<ChallengeView | null> {
  // Tarot AI readings only: a Zi Wei reading (no spread) has no challenge at launch (spec §9).
  if (reading.kind !== "ai" || reading.status !== "ready" || reading.spread === null) return null;
  const [c, mode] = await Promise.all([challengeRow(db, reading.id), getSetting(db, "challenge_mode")]);
  const retry = retryAt(c);
  const open = isOpen(c);
  const price = mode === "paid" && open && !retry ? await challengePrice(db, reading) : null;
  const offer = mode === "off" || (!open && !retry) ? null : !(await aiReady(db, now)) ? "paused" : retry ? "free" : mode === "paid" && !price ? "paused" : mode;
  const status = !c || c.status === "expired" ? null : c.status;
  return { offer, status, draft: c?.status === "ready" ? (c.draft as Draft) : null, price: price?.amount ?? null, retryAt: retry?.toISOString() ?? null };
}

export type ChallengeRequest = { outcome: "writing" | "exists" | "off" | "missing" | "paused" } | { outcome: "wait"; retryAt: Date } | { outcome: "checkout"; url: string };

export interface ChallengeDeps {
  db: AnyDb;
  send: Send;
  now: Date;
  stripeFor: StripeFor | null;
  appUrl: string;
}

/** A checkout stays open this long, as for readings. */
const OPEN_MS = 30 * 60_000;

/**
 * The person asks for a challenge to their ready AI reading. Free: queued at once. Paid: its own Stripe Checkout,
 * queued once Stripe says it's paid. Two taps make one challenge (or the same checkout).
 */
export async function requestChallenge(deps: ChallengeDeps, userId: string, readingId: string): Promise<ChallengeRequest> {
  const { db, now } = deps;
  if (!UUID.test(readingId)) return { outcome: "missing" };
  const pr = schema.paidReading;
  const [r] = await db
    // An app reading (joined to its person), so never a partner's Stars order: its currency is the app's.
    .select({ id: pr.id, userId: schema.user.id, kind: pr.kind, status: pr.status, spread: pr.spread, currency: sql<"sgd" | "usd">`${pr.currency}`, email: schema.user.email })
    .from(pr)
    .innerJoin(schema.user, eq(schema.user.id, pr.userId))
    .where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "ai"), eq(pr.status, "ready"), inArray(pr.service, ["tarot", "oracle"])));
  if (!r) return { outcome: "missing" };
  const [mode, c] = await Promise.all([getSetting(db, "challenge_mode"), challengeRow(db, readingId)]);
  if (mode === "off") return { outcome: "off" };
  const retry = retryAt(c);
  if (!isOpen(c) && !retry) return { outcome: "exists" };
  if (retry && retry > now) return { outcome: "wait", retryAt: retry };
  if (!(await aiReady(db, now))) return { outcome: "paused" };
  if (mode === "paid" && !retry) return paidCheckout(deps, r, c);

  const rc = schema.readingChallenge;
  const started = retry
    ? await db
        .update(rc)
        .set({ status: "writing", step: "write", tries: 0, revised: false, services: null, draft: null, checks: null, failedAt: null, attempts: 2, progressAt: now })
        .where(and(eq(rc.paidReadingId, readingId), eq(rc.status, "failed"), eq(rc.attempts, 1), isNull(rc.amountMinor)))
        .returning({ id: rc.paidReadingId })
    : c
      ? (await (c.status === "awaiting_payment" ? closeCheckout(deps, c) : true))
        ? await db
            .update(rc)
            .set({ status: "writing", step: "write", tries: 0, amountMinor: null, currency: null, stripeMode: null, stripeSessionId: null, paymentIntent: null, createdAt: now, progressAt: now })
            .where(and(eq(rc.paidReadingId, readingId), inArray(rc.status, ["expired", "awaiting_payment"]), eq(rc.createdAt, c.createdAt)))
            .returning({ id: rc.paidReadingId })
        : []
      : await db.insert(rc).values({ paidReadingId: readingId, status: "writing", step: "write", createdAt: now, progressAt: now }).onConflictDoNothing().returning({ id: rc.paidReadingId });
  if (!started.length) return { outcome: "exists" };
  await deps.send({ readingId, step: "write", tries: 0, challenge: true });
  return { outcome: "writing" };
}

/**
 * Closes a challenge's unpaid checkout at Stripe, with the key of the mode it was opened in. False when it can't be
 * closed (no key, or Stripe says it was completed): never offer a second way to pay, or a free one, beside it.
 */
async function closeCheckout(deps: ChallengeDeps, c: Row): Promise<boolean> {
  if (!c.stripeSessionId) return true;
  const own = c.stripeMode ? deps.stripeFor?.(c.stripeMode) : null;
  if (!own) return false;
  try {
    await expireCheckoutSession(own, c.stripeSessionId);
    return true;
  } catch (e) {
    if (!(e instanceof StripeError)) throw e;
    return e.code === "checkout_session_expired" || e.status === 404;
  }
}

/** A paid challenge's checkout: reuses one still open, otherwise closes it and opens a new one. */
async function paidCheckout(deps: ChallengeDeps, r: ReadingRef & { email: string }, c: Row | undefined): Promise<ChallengeRequest> {
  const { db, now } = deps;
  const price = await challengePrice(db, r);
  const stripe = price ? deps.stripeFor?.(price.mode) : null;
  if (!price || !stripe) return { outcome: "paused" };
  const rc = schema.readingChallenge;
  if (c?.status === "awaiting_payment" && c.stripeSessionId) {
    const own = c.stripeMode ? deps.stripeFor?.(c.stripeMode) : null;
    if (!own) return { outcome: "paused" };
    const s = await retrieveCheckoutSession(own, c.stripeSessionId).catch(() => null);
    if (s && s.payment_status !== "paid" && s.url && c.amountMinor === price.amount && c.stripeMode === price.mode) return { outcome: "checkout", url: s.url };
    if (!(await closeCheckout(deps, c))) return { outcome: "paused" };
  }
  const fields = { status: "awaiting_payment" as const, step: null, amountMinor: price.amount, currency: r.currency, stripeMode: price.mode, stripeSessionId: null, paymentIntent: null, createdAt: now, progressAt: now };
  const claimed = c
    ? await db
        .update(rc)
        .set(fields)
        .where(and(eq(rc.paidReadingId, r.id), inArray(rc.status, ["expired", "awaiting_payment"]), eq(rc.createdAt, c.createdAt)))
        .returning({ id: rc.paidReadingId })
    : await db.insert(rc).values({ paidReadingId: r.id, ...fields }).onConflictDoNothing().returning({ id: rc.paidReadingId });
  if (!claimed.length) return { outcome: "exists" };
  const session = await createCheckoutSession(
    stripe,
    {
      mode: "payment",
      line_items: [{ price: price.priceId, quantity: 1 }],
      metadata: { challenge_for: r.id },
      customer_email: r.email,
      success_url: `${deps.appUrl}/ask/${r.id}`,
      cancel_url: `${deps.appUrl}/ask/${r.id}`,
      expires_at: Math.floor(now.getTime() / 1000) + OPEN_MS / 1000
    },
    `challenge-${r.id}-${now.getTime()}`
  );
  await db.update(rc).set({ stripeSessionId: session.id }).where(and(eq(rc.paidReadingId, r.id), eq(rc.status, "awaiting_payment")));
  return { outcome: "checkout", url: session.url ?? "" };
}

/**
 * Stripe says a challenge's checkout was paid. Acts once, only on that checkout while it waits for payment (or Astro
 * closed it unpaid): starts writing. A wrong amount or currency is refunded at once.
 */
export async function markChallengePaid(db: AnyDb, send: Send, readingId: string, session: PaidSession, now: Date, mode: StripeMode): Promise<"writing" | "already" | "mismatch" | "missing"> {
  if (!UUID.test(readingId)) return "missing";
  const rc = schema.readingChallenge;
  const [c] = await db.select({ status: rc.status, amountMinor: rc.amountMinor, currency: rc.currency, mode: rc.stripeMode, sessionId: rc.stripeSessionId }).from(rc).where(eq(rc.paidReadingId, readingId));
  if (!c || c.sessionId !== session.id) return "missing";
  const at = and(eq(rc.paidReadingId, readingId), eq(rc.stripeSessionId, session.id), inArray(rc.status, ["awaiting_payment", "expired"]));
  const right = session.amount_total === c.amountMinor && session.currency?.toLowerCase() === c.currency && mode === c.mode;
  const moved = await db
    .update(rc)
    .set(right ? { status: "writing", step: "write", tries: 0, paymentIntent: session.payment_intent ?? null, paidAt: now, progressAt: now } : { status: "refunding", step: null, paymentIntent: session.payment_intent ?? null, paidAt: now, progressAt: now })
    .where(at)
    .returning({ id: rc.paidReadingId });
  if (!moved.length) return "already";
  await send(right ? { readingId, step: "write", tries: 0, challenge: true } : { readingId, step: "refund", tries: 0, challenge: true });
  return right ? "writing" : "mismatch";
}

/** Stripe closed an unpaid checkout: the person may ask again. */
export async function markChallengeExpired(db: AnyDb, readingId: string, sessionId: string, now: Date): Promise<void> {
  if (!UUID.test(readingId)) return;
  const rc = schema.readingChallenge;
  await db.update(rc).set({ status: "expired", progressAt: now }).where(and(eq(rc.paidReadingId, readingId), eq(rc.stripeSessionId, sessionId), eq(rc.status, "awaiting_payment")));
}

/** Stripe finished a challenge's refund. */
export async function markChallengeRefunded(db: AnyDb, paymentIntent: string, refundId: string | null, now: Date): Promise<void> {
  const rc = schema.readingChallenge;
  await db
    .update(rc)
    .set({ status: "refunded", progressAt: now, ...(refundId ? { refundId } : {}) })
    .where(and(eq(rc.paymentIntent, paymentIntent), eq(rc.status, "refunding")));
}

/** The person came back from Stripe before the webhook: asks Stripe whether the challenge's checkout was paid. */
export async function confirmChallenge(deps: { db: AnyDb; send: Send; now: Date; stripeFor: StripeFor }, readingId: string): Promise<void> {
  const c = await challengeRow(deps.db, readingId);
  if (c?.status !== "awaiting_payment" || !c.stripeSessionId || !c.stripeMode) return;
  const stripe = deps.stripeFor(c.stripeMode);
  if (!stripe) return;
  const s = await retrieveCheckoutSession(stripe, c.stripeSessionId).catch(() => null);
  if (s?.payment_status === "paid") await markChallengePaid(deps.db, deps.send, readingId, { id: c.stripeSessionId, amount_total: s.amount_total, currency: s.currency, payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : null }, deps.now, c.stripeMode);
}

/** Asks Stripe to refund a paid challenge (key `refund-challenge-{id}`, so a retry never refunds twice). */
export async function performChallengeRefund(deps: { db: AnyDb; stripeFor: StripeFor; now: () => Date }, readingId: string): Promise<void> {
  const rc = schema.readingChallenge;
  const c = await challengeRow(deps.db, readingId);
  if (!c || c.status !== "refunding" || c.refundId || !c.paymentIntent || !c.stripeMode) return;
  const stripe = deps.stripeFor(c.stripeMode);
  if (!stripe) return void console.error("astro-api: no Stripe key for challenge refund", readingId, c.stripeMode);
  const refund = await createRefund(stripe, c.paymentIntent, `refund-challenge-${readingId}`, { challenge_for: readingId });
  await deps.db.update(rc).set({ refundId: refund.id, progressAt: deps.now() }).where(and(eq(rc.paidReadingId, readingId), eq(rc.status, "refunding")));
}

const MIN = 60_000;

/**
 * The challenges' share of the paid sweep: closes checkouts unpaid after an hour, ends a challenge with no progress
 * for 15 minutes (free fails, paid is refunded), retries refunds that never reached Stripe, and resends quiet steps.
 */
export async function challengeSweep(deps: { db: AnyDb; sendMany: SendMany }, now: Date, budget: number): Promise<number> {
  const { db } = deps;
  const rc = schema.readingChallenge;
  const at = (ms: number) => new Date(now.getTime() - ms);
  let left = budget;
  const bulk = async (where: SQL | undefined, set: Partial<typeof rc.$inferInsert>, order = rc.progressAt) => {
    if (left <= 0) return [];
    const ids = db.select({ id: rc.paidReadingId }).from(rc).where(where).orderBy(asc(order)).limit(left);
    const rows = await db.update(rc).set(set).where(and(inArray(rc.paidReadingId, ids), where)).returning({ id: rc.paidReadingId, step: rc.step, tries: rc.tries });
    left -= rows.length;
    return rows;
  };
  const writing = eq(rc.status, "writing");
  await bulk(and(eq(rc.status, "awaiting_payment"), lt(rc.createdAt, at(60 * MIN))), { status: "expired", progressAt: now }, rc.createdAt);
  await bulk(and(writing, isNull(rc.amountMinor), lt(rc.progressAt, at(15 * MIN))), { status: "failed", step: null, failedAt: now, progressAt: now });
  const stuck = await bulk(and(writing, isNotNull(rc.amountMinor), lt(rc.progressAt, at(15 * MIN))), { status: "refunding", step: null, progressAt: now });
  const lost = await bulk(and(eq(rc.status, "refunding"), isNull(rc.refundId), lt(rc.progressAt, at(10 * MIN))), { progressAt: now });
  const quiet = await bulk(and(writing, lt(rc.progressAt, at(3 * MIN)), gte(rc.progressAt, at(15 * MIN))), { progressAt: now });
  const messages: StepMessage[] = [
    ...[...stuck, ...lost].map((r) => ({ readingId: r.id, step: "refund" as const, tries: 0, challenge: true as const })),
    ...quiet.filter((r) => r.step).map((r) => ({ readingId: r.id, step: r.step!, tries: r.tries, challenge: true as const }))
  ];
  if (messages.length) await deps.sendMany(messages);
  return budget - left;
}

/**
 * One step of a challenge. Like a reading's step: does nothing unless the challenge is still at exactly this step and
 * try; one AI call; saves before queuing the next. Can't be written (out of tries, checks fail after the revision, or
 * the question declined): a free challenge fails, a paid one goes to refunding.
 */
export async function runChallengeStep(deps: PipelineDeps, msg: StepMessage): Promise<void> {
  if (msg.step === "refund") return performChallengeRefund(deps, msg.readingId);
  if (msg.step !== "write" && msg.step !== "revise" && msg.step !== "check_1" && msg.step !== "check_2") return;
  const step = msg.step;
  const { db } = deps;
  const rc = schema.readingChallenge;
  const pr = schema.paidReading;
  const [r] = await db
    .select({ status: rc.status, step: rc.step, tries: rc.tries, revised: rc.revised, services: rc.services, draft: rc.draft, checks: rc.checks, amountMinor: rc.amountMinor, question: pr.question, spread: pr.spread, drawSessionId: pr.drawSessionId, original: pr.draft, lang: pr.locale })
    .from(rc)
    .innerJoin(pr, eq(pr.id, rc.paidReadingId))
    .where(eq(rc.paidReadingId, msg.readingId));
  if (!r || r.status !== "writing" || r.step !== step || r.tries !== msg.tries || !r.drawSessionId || !r.original) return;
  const now = deps.now();
  const id = msg.readingId;
  const at = and(eq(rc.paidReadingId, id), eq(rc.status, "writing"), eq(rc.step, step), eq(rc.tries, msg.tries));
  const save = async (changes: Partial<typeof rc.$inferInsert>) => (await db.update(rc).set({ ...changes, progressAt: now }).where(at).returning({ id: rc.paidReadingId })).length > 0;
  const next = (s: typeof step, tries: number, delaySeconds?: number) => deps.send({ readingId: id, step: s, tries, challenge: true }, delaySeconds ? { delaySeconds } : undefined);
  const fail = async (changes: Partial<typeof rc.$inferInsert> = {}) => {
    const paid = r.amountMinor !== null;
    if ((await save({ ...changes, status: paid ? "refunding" : "failed", step: null, failedAt: now })) && paid) await deps.send({ readingId: id, step: "refund", tries: 0, challenge: true });
  };

  let services = r.services as Services | null;
  if (!services) {
    services = await choose(db, now);
    if (!services) return fail();
    await db.update(rc).set({ services }).where(at);
  }
  const role = ROLE_OF[step];
  // A challenge is written in its reading's language.
  const lang = r.lang === "zh" ? "zh" : "en";
  const [cards, guidance] = await Promise.all([drawnCards(db, r.drawSessionId, r.spread ?? "one", lang), drawnGuidance(db, id, r.drawSessionId, lang)]);
  const original = r.original as Draft;
  const draft = r.draft as Draft | null;
  const checks = (r.checks as Checks | null) ?? {};
  const ownDeck = role === "writer" && (await isOwnDeck(db, r.drawSessionId));
  const prompt =
    step === "write"
      ? challengePrompt(r.question, cards, original, ownDeck, lang, guidance)
      : step === "revise"
        ? challengeRevisePrompt(r.question, cards, original, draft!, [...(checks.check_1?.issues ?? []), ...(checks.check_2?.issues ?? [])], ownDeck, lang, guidance)
        : step === "check_1"
          ? checker1Prompt(cards, draft!, original, lang, guidance)
          : checker2Prompt(cards, draft!, original, lang, guidance);

  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, prompt) : ({ ok: false, failure: "other", error: "missing service" } as const);
  const parsed = out.ok ? (role === "writer" ? parseDraft(out.text, r.spread ?? "one") : parseCheck(out.text)) : null;
  if (!parsed) {
    const f = failedTry(out);
    if (svc) await coolDown(db, svc.id, f, now);
    const tries = msg.tries + 1;
    if (tries >= MAX_TRIES) return fail();
    const again = await nextTry(db, services, role, now, f);
    if (!again) return fail();
    if (await save({ tries, services: again.services })) await next(step, tries, again.delaySeconds);
    return;
  }

  if (role === "writer") {
    if ("declined" in parsed) return fail();
    if (await save({ draft: parsed, step: "check_1", tries: 0, ...(step === "revise" ? { revised: true } : {}) })) await next("check_1", 0);
    return;
  }
  const check = parsed as { pass: boolean; issues: string[] };
  const nextChecks = { ...checks, [step]: check };
  if (!check.pass) {
    if (r.revised) return fail({ checks: nextChecks });
    if (await save({ checks: nextChecks, step: "revise", tries: 0 })) await next("revise", 0);
    return;
  }
  if (step === "check_1") {
    if (await save({ checks: nextChecks, step: "check_2", tries: 0 })) await next("check_2", 0);
    return;
  }
  await save({ checks: nextChecks, status: "ready", step: null });
}
