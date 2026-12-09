import { emailWording } from "../copy";
import { and, eq, inArray, rowsOf, schema, sql, type AnyDb, type schema as S } from "@astro/db";
import { cancelPaymentIntent, createRefund, holdReleasedEmail, ownerAiPausedEmail, refundedEmail, StripeError, type Mail } from "@astro/server";
import { reverseEarning } from "./reader/earnings";
import { badRefunds, BREAKER_AT } from "./services";
import type { StripeFor } from "./types";
import { formatMoney } from "./money";
import { tellPartner, type TellPartner } from "./partner";
import type { Send } from "./types";

export type RefundReason = (typeof S.REFUND_REASONS)[number];

/** Statuses a refund may start from. `ready` only by hand (a problem report); `picking` when a reading is stuck. */
const FROM = { auto: ["picking", "writing"], manual: ["picking", "writing", "ready"] } as const;

/**
 * Marks a paid reading for a full refund and queues the refund. Only from a state that can still be refunded, so the
 * pipeline, the sweep and a person in the portal can't refund twice. True if this call started it.
 */
export async function requestRefund(db: AnyDb, send: Send, readingId: string, reason: RefundReason, now: Date): Promise<boolean> {
  const moved = await db
    .update(schema.paidReading)
    .set({ status: "refunding", refundReason: reason, step: null, progressAt: now })
    .where(and(eq(schema.paidReading.id, readingId), inArray(schema.paidReading.status, [...FROM[reason === "manual" ? "manual" : "auto"]])))
    .returning({ id: schema.paidReading.id });
  if (!moved.length) return false;
  await send({ readingId, step: "refund", tries: 0 });
  return true;
}

export interface RefundDeps {
  db: AnyDb;
  stripeFor: StripeFor;
  mail: (m: Mail) => Promise<void>;
  appUrl: string;
  now: () => Date;
  /** Tells the partner (Metadosi) about a refunded order of theirs; it refunds the Stars itself. */
  tellPartner?: TellPartner;
}

/**
 * A partner's order (paid in Telegram Stars): there is nothing for Astro to refund, so it's marked refunded at once
 * and the partner is told; the partner refunds the Stars (Telegram's refundStarPayment) and tells the person.
 */
async function refundPartnerOrder(deps: RefundDeps, readingId: string): Promise<void> {
  const now = deps.now();
  const moved = await deps.db
    .update(schema.paidReading)
    .set({ status: "refunded", refundedAt: now, progressAt: now })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "refunding")))
    .returning({ kind: schema.paidReading.kind });
  if (!moved.length) return;
  await tellPartner(deps.db, deps.tellPartner, readingId, now);
  await alertIfStopped(deps, now);
}

/**
 * Asks Stripe for the refund (idempotency key `refund-{id}`, so a retry never refunds twice) and emails the person
 * once. Stripe's webhook later marks the reading refunded. A Stripe error leaves it `refunding` for the sweep.
 */
export async function performRefund(deps: RefundDeps, readingId: string): Promise<void> {
  const { db } = deps;
  const [r] = await db
    .select({ kind: schema.paidReading.kind, held: schema.paidReading.held, capturedAt: schema.paidReading.capturedAt, status: schema.paidReading.status, paymentIntent: schema.paidReading.paymentIntent, refundId: schema.paidReading.refundId, amountMinor: schema.paidReading.amountMinor, currency: schema.paidReading.currency, mode: schema.paidReading.stripeMode, email: schema.user.email, locale: schema.user.locale, partner: schema.paidReading.partnerSubject })
    .from(schema.paidReading)
    .leftJoin(schema.user, eq(schema.user.id, schema.paidReading.userId))
    .where(eq(schema.paidReading.id, readingId));
  if (r?.partner && r.status === "refunding") return refundPartnerOrder(deps, readingId);
  if (!r || r.status !== "refunding" || r.refundId || !r.paymentIntent || !r.email || !r.locale) return;
  // Refunded with the key of the mode it was paid in. Without that key it stays refunding for the sweep to retry.
  const stripe = deps.stripeFor(r.mode);
  if (!stripe) return void console.error("astro-api: no Stripe key for refund", readingId, r.mode);
  // A card that was only held is let go instead: no money moved, so there's no refund and no Stripe fee.
  if (r.held && !r.capturedAt && (await release(deps, stripe, r.paymentIntent, readingId))) {
    await deps.mail(holdReleasedEmail(r.email, formatMoney(r.amountMinor, r.currency), `${deps.appUrl}/journal`, await emailWording(db, r.locale))).catch(() => console.error("astro-api: hold email not sent", readingId));
    if (r.kind === "ai") await alertIfStopped(deps, deps.now());
    return;
  }
  const refund = await createRefund(stripe, r.paymentIntent, `refund-${readingId}`, { reading_id: readingId });
  const saved = await db
    .update(schema.paidReading)
    .set({ refundId: refund.id, progressAt: deps.now() })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "refunding")))
    .returning({ id: schema.paidReading.id });
  if (!saved.length) return;
  await deps.mail(refundedEmail(r.email, formatMoney(r.amountMinor, r.currency), `${deps.appUrl}/journal`, await emailWording(db, r.locale))).catch(() => console.error("astro-api: refund email not sent", readingId));
  if (r.kind === "ai") await alertIfStopped(deps, deps.now());
}

/**
 * Lets a held card go (key `release-{id}`) and marks the reading refunded with nothing charged. False if Stripe says
 * it was charged after all (the hold can't be cancelled): then it's refunded the usual way.
 */
async function release(deps: RefundDeps, stripe: NonNullable<ReturnType<StripeFor>>, pi: string, readingId: string): Promise<boolean> {
  try {
    await cancelPaymentIntent(stripe, pi, `release-${readingId}`);
  } catch (e) {
    if (e instanceof StripeError && e.code === "payment_intent_unexpected_state") return false;
    throw e;
  }
  const now = deps.now();
  const done = await deps.db
    .update(schema.paidReading)
    .set({ status: "refunded", refundedAt: now, progressAt: now })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "refunding")))
    .returning({ kind: schema.paidReading.kind });
  // A reader reading refunded between delivery and its charge: the reader's earning goes too.
  if (done[0]?.kind === "reader") await reverseEarning(deps.db, readingId, now);
  return true;
}

/** The refund that brings the AI safety stop on (exactly the BREAKER_AT-th) emails the owner once. */
async function alertIfStopped(deps: RefundDeps, now: Date): Promise<void> {
  const n = await badRefunds(deps.db, now);
  if (n !== BREAKER_AT) return;
  const [owner] = rowsOf<{ email: string; locale: string }>(await deps.db.execute(sql`select u.email, u.locale from "user" u join staff_role s on s.user_id = u.id where s.role = 'owner' and s.revoked_at is null limit 1`));
  if (owner) await deps.mail(ownerAiPausedEmail(owner.email, n, await emailWording(deps.db, owner.locale))).catch(() => console.error("astro-api: AI paused email not sent"));
}
