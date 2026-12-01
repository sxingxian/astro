import { emailWording } from "../copy";
import { and, eq, inArray, schema, type AnyDb, type schema as S } from "@astro/db";
import { createRefund, refundedEmail, type Mail } from "@astro/server";
import type { StripeFor } from "./types";
import { formatMoney } from "./money";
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
}

/**
 * Asks Stripe for the refund (idempotency key `refund-{id}`, so a retry never refunds twice) and emails the person
 * once. Stripe's webhook later marks the reading refunded. A Stripe error leaves it `refunding` for the sweep.
 */
export async function performRefund(deps: RefundDeps, readingId: string): Promise<void> {
  const { db } = deps;
  const [r] = await db
    .select({ status: schema.paidReading.status, paymentIntent: schema.paidReading.paymentIntent, refundId: schema.paidReading.refundId, amountMinor: schema.paidReading.amountMinor, currency: schema.paidReading.currency, mode: schema.paidReading.stripeMode, email: schema.user.email, locale: schema.user.locale })
    .from(schema.paidReading)
    .innerJoin(schema.user, eq(schema.user.id, schema.paidReading.userId))
    .where(eq(schema.paidReading.id, readingId));
  if (!r || r.status !== "refunding" || r.refundId || !r.paymentIntent) return;
  // Refunded with the key of the mode it was paid in. Without that key it stays refunding for the sweep to retry.
  const stripe = deps.stripeFor(r.mode);
  if (!stripe) return void console.error("astro-api: no Stripe key for refund", readingId, r.mode);
  const refund = await createRefund(stripe, r.paymentIntent, `refund-${readingId}`, { reading_id: readingId });
  const saved = await db
    .update(schema.paidReading)
    .set({ refundId: refund.id, progressAt: deps.now() })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "refunding")))
    .returning({ id: schema.paidReading.id });
  if (saved.length) await deps.mail(refundedEmail(r.email, formatMoney(r.amountMinor, r.currency), `${deps.appUrl}/journal`, await emailWording(db, r.locale))).catch(() => console.error("astro-api: refund email not sent", readingId));
}
