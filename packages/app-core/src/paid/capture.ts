import { and, eq, inArray, isNotNull, isNull, lt, not, or, schema, type AnyDb } from "@astro/db";
import { capturePaymentIntent, StripeError } from "@astro/server";
import type { StripeFor } from "./types";

type Deps = { db: AnyDb; stripeFor: StripeFor };
const pr = schema.paidReading;
/** Statuses after the reading reached the person: the moment its held card is charged. */
const DELIVERED = ["ready", "follow_up", "answered"] as const;
/** A card hold lasts about 7 days, so a reading still open after 6 is charged then (a later failure is a normal refund). */
const HOLD_MS = 6 * 24 * 60 * 60_000;

/**
 * Charges a reading's held card (idempotency key `capture-{id}`, so a retry never charges twice) and records when.
 * Nothing for a card charged at checkout or already charged. A Stripe error leaves it for the sweep to try again.
 */
export async function captureReading(deps: Deps, readingId: string, now: Date): Promise<boolean> {
  const [r] = await deps.db.select({ held: pr.held, capturedAt: pr.capturedAt, pi: pr.paymentIntent, mode: pr.stripeMode }).from(pr).where(eq(pr.id, readingId));
  if (!r?.held || r.capturedAt || !r.pi) return false;
  const stripe = deps.stripeFor(r.mode);
  if (!stripe) return void console.error("astro-api: no Stripe key to charge", readingId, r.mode), false;
  try {
    await capturePaymentIntent(stripe, r.pi, `capture-${readingId}`);
  } catch (e) {
    if (!(e instanceof StripeError)) throw e;
    // The reading and the error code only: a hold that ran out can't be charged, and the person keeps the reading.
    console.error("astro-api: charge failed", readingId, e.code ?? e.status);
    return false;
  }
  await deps.db.update(pr).set({ capturedAt: now }).where(and(eq(pr.id, readingId), isNull(pr.capturedAt)));
  return true;
}

/** The sweep's charges: delivered readings not charged yet, and readings whose hold is about to run out. At most 10 a run. */
export async function captureDue(deps: Deps, now: Date): Promise<number> {
  const rows = await deps.db
    .select({ id: pr.id })
    .from(pr)
    .where(
      and(
        eq(pr.held, true),
        isNull(pr.capturedAt),
        isNotNull(pr.paymentIntent),
        or(inArray(pr.status, [...DELIVERED]), and(lt(pr.paidAt, new Date(now.getTime() - HOLD_MS)), not(inArray(pr.status, ["awaiting_payment", "expired", "refunding", "refunded"]))))
      )
    )
    .orderBy(pr.paidAt)
    .limit(10);
  let n = 0;
  for (const r of rows) if (await captureReading(deps, r.id, now)) n += 1;
  return n;
}
