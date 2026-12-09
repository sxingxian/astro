import { and, desc, eq, gt, gte, inArray, isNotNull, schema, sql, type AnyDb } from "@astro/db";
import type { StripeMode } from "@astro/db/schema";
import { localDay } from "@astro/draw";
import { createCheckoutSession, createRefund, getSetting, retrieveCheckoutSession } from "@astro/server";
import { isStaff, type PaidSession } from "./checkout";
import { currencyFor, type Currency } from "./money";
import type { StripeFor } from "./types";

/**
 * The Daily pass (Numbers plan, 9 Dec): 14 or 30 days, one payment, no renewal. One pass opens Numbers and, from Zi
 * Wei Part C, the Zi Wei daily insight. Whether a pass is active is decided here, on the server, on every call.
 */

export type PassDays = 14 | 30;
const SPREAD = { 14: "d14", 30: "d30" } as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A checkout stays open this long; asking again within it reuses the same one. */
const OPEN_MS = 30 * 60_000;

export interface PassView {
  /** The pass covering today, through the last day of any pass bought after it. */
  active: { endsOn: string; daysLeft: number } | null;
  currency: Currency;
  /** Each length's price in minor units, or null when it isn't for sale. */
  prices: Record<PassDays, number | null>;
  state: "open" | "paused";
}

const dp = schema.dailyPass;

/** The person's pass for `today` (their local date), or null. Paid passes only; refunded ones open nothing. */
export async function activePass(db: AnyDb, userId: string, today: string): Promise<PassView["active"]> {
  const rows = await db
    .select({ startsOn: dp.startsOn, endsOn: dp.endsOn })
    .from(dp)
    .where(and(eq(dp.userId, userId), eq(dp.status, "paid"), gte(dp.endsOn, today)));
  if (!rows.some((r) => r.startsOn! <= today)) return null;
  // Passes bought while one runs start the day after it ends, so the run is unbroken up to the latest end.
  const endsOn = rows.map((r) => r.endsOn!).sort().at(-1)!;
  const daysLeft = Math.round((Date.parse(endsOn) - Date.parse(today)) / 86_400_000) + 1;
  return { endsOn, daysLeft };
}

/** Both lengths' prices in the current Stripe mode (test mode: staff only). */
async function passPrices(db: AnyDb, userId: string, currency: Currency, stripeFor: StripeFor | null) {
  const mode = await getSetting(db, "stripe_mode");
  const none = { mode, rows: [] as { spread: string; amount: number; priceId: string | null }[] };
  if (!stripeFor?.(mode) || (mode === "test" && !(await isStaff(db, userId)))) return none;
  const p = schema.price;
  const rows = await db
    .select({ spread: p.spread, amount: p.amountMinor, priceId: p.stripePriceId })
    .from(p)
    .where(and(eq(p.product, "daily_pass"), eq(p.currency, currency), eq(p.mode, mode), isNotNull(p.stripePriceId)));
  return { mode, rows };
}

export async function passView(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, stripeFor: StripeFor | null): Promise<PassView> {
  const currency = currencyFor(country);
  const [active, { rows }] = await Promise.all([activePass(db, userId, localDay(now, tz)), passPrices(db, userId, currency, stripeFor)]);
  const prices = { 14: rows.find((r) => r.spread === SPREAD[14])?.amount ?? null, 30: rows.find((r) => r.spread === SPREAD[30])?.amount ?? null };
  return { active, currency, prices, state: prices[14] !== null || prices[30] !== null ? "open" : "paused" };
}

export interface PassCheckoutDeps {
  db: AnyDb;
  now: Date;
  stripeFor: StripeFor | null;
  appUrl: string;
}

export type PassCheckout = { outcome: "checkout"; url: string } | { outcome: "paused" };

/** Opens (or reuses, within 30 minutes) a Stripe Checkout for one pass. Nothing opens until Stripe says it's paid. */
/** `from`: the screen the pass was bought from, where Stripe sends the person back (Numbers, or Zi Wei's Chart tab). */
export async function startPassCheckout(deps: PassCheckoutDeps, input: { userId: string; email: string; days: PassDays; country: string | null; tz: string; from?: "numbers" | "chart" }): Promise<PassCheckout> {
  const { db, now } = deps;
  const currency = currencyFor(input.country);
  const { mode, rows } = await passPrices(db, input.userId, currency, deps.stripeFor);
  const price = rows.find((r) => r.spread === SPREAD[input.days]);
  const stripe = deps.stripeFor?.(mode);
  if (!price?.priceId || !stripe) return { outcome: "paused" };

  const [open] = await db
    .select({ sessionId: dp.stripeSessionId })
    .from(dp)
    .where(and(eq(dp.userId, input.userId), eq(dp.status, "awaiting_payment"), eq(dp.days, input.days), eq(dp.currency, currency), eq(dp.amountMinor, price.amount), eq(dp.stripeMode, mode), gt(dp.createdAt, new Date(now.getTime() - OPEN_MS)), isNotNull(dp.stripeSessionId)))
    .orderBy(desc(dp.createdAt))
    .limit(1);
  if (open) {
    const s = await retrieveCheckoutSession(stripe, open.sessionId!).catch(() => null);
    if (s?.url && s.payment_status !== "paid") return { outcome: "checkout", url: s.url };
  }

  const row = (await db.insert(dp).values({ userId: input.userId, days: input.days, currency, amountMinor: price.amount, stripeMode: mode, timeZone: input.tz, createdAt: now }).returning({ id: dp.id }))[0]!;
  const session = await createCheckoutSession(
    stripe,
    {
      mode: "payment",
      line_items: [{ price: price.priceId, quantity: 1 }],
      // Never client_reference_id: the webhook reads that as a paid reading's id.
      metadata: { pass_id: row.id },
      customer_email: input.email,
      success_url: `${deps.appUrl}/${input.from ?? "numbers"}?pass=back`,
      cancel_url: `${deps.appUrl}/${input.from ?? "numbers"}`,
      expires_at: Math.floor(now.getTime() / 1000) + OPEN_MS / 1000
    },
    `pass-${row.id}`
  );
  await db.update(dp).set({ stripeSessionId: session.id }).where(eq(dp.id, row.id));
  return { outcome: "checkout", url: session.url ?? "" };
}

/**
 * Stripe says a pass's checkout was paid. Acts once, only on that checkout: the pass starts today in the person's time
 * zone, or the day after their latest pass ends. A wrong amount, currency or mode opens nothing and is refunded.
 */
export async function markPassPaid(db: AnyDb, stripeFor: StripeFor | null, passId: string, session: PaidSession, now: Date, mode: StripeMode): Promise<"paid" | "already" | "mismatch" | "missing"> {
  if (!UUID.test(passId)) return "missing";
  const [p] = await db.select().from(dp).where(eq(dp.id, passId));
  if (!p || p.stripeSessionId !== session.id) return "missing";
  if (p.status === "refunding") {
    // A retried event: the refund may not have reached Stripe the first time.
    await refundPass(db, stripeFor, p.id);
    return "mismatch";
  }
  const right = session.amount_total === p.amountMinor && session.currency?.toLowerCase() === p.currency && mode === p.stripeMode;
  const at = and(eq(dp.id, passId), eq(dp.stripeSessionId, session.id), inArray(dp.status, ["awaiting_payment", "expired"]));
  const pi = session.payment_intent ?? null;
  if (!right) {
    const moved = await db.update(dp).set({ status: "refunding", paymentIntent: pi, paidAt: now }).where(at).returning({ id: dp.id });
    if (!moved.length) return "already";
    await refundPass(db, stripeFor, passId);
    return "mismatch";
  }
  const today = localDay(now, p.timeZone);
  // shortcut: two passes paid in the same instant could overlap by a few days (the person loses days, never money); add a lock if that's ever seen.
  const start = sql`greatest(${today}::date, coalesce((select max(d.ends_on) + 1 from daily_pass d where d.user_id = ${p.userId} and d.status = 'paid'), ${today}::date))`;
  const moved = await db
    .update(dp)
    .set({ status: "paid", paymentIntent: pi, paidAt: now, startsOn: sql`${start}`, endsOn: sql`${start} + ${p.days - 1}::int` })
    .where(at)
    .returning({ id: dp.id });
  return moved.length ? "paid" : "already";
}

/** Asks Stripe to refund a pass stuck in "refunding" (key `refund-pass-{id}`, so a retry never refunds twice). Throws so Stripe retries the event. */
async function refundPass(db: AnyDb, stripeFor: StripeFor | null, passId: string): Promise<void> {
  const [p] = await db.select().from(dp).where(eq(dp.id, passId));
  if (!p || p.status !== "refunding" || p.refundId || !p.paymentIntent) return;
  const stripe = stripeFor?.(p.stripeMode);
  if (!stripe) throw new Error("no Stripe key for pass refund");
  const refund = await createRefund(stripe, p.paymentIntent, `refund-pass-${passId}`, { pass_id: passId });
  await db.update(dp).set({ refundId: refund.id }).where(and(eq(dp.id, passId), eq(dp.status, "refunding")));
}

/** Stripe closed an unpaid checkout. */
export async function markPassExpired(db: AnyDb, passId: string, sessionId: string): Promise<void> {
  if (!UUID.test(passId)) return;
  await db.update(dp).set({ status: "expired" }).where(and(eq(dp.id, passId), eq(dp.stripeSessionId, sessionId), eq(dp.status, "awaiting_payment")));
}

/** Stripe refunded a pass's payment in full (the owner in Stripe, or a mismatch): the pass ends at once. */
export async function markPassRefunded(db: AnyDb, paymentIntent: string, refundId: string | null, now: Date): Promise<void> {
  await db
    .update(dp)
    .set({ status: "refunded", refundedAt: now, ...(refundId ? { refundId } : {}) })
    .where(and(eq(dp.paymentIntent, paymentIntent), inArray(dp.status, ["paid", "refunding"])));
}

/** The person came back from Stripe before the webhook: asks Stripe about their open checkouts. */
export async function confirmPasses(db: AnyDb, stripeFor: StripeFor, userId: string, now: Date): Promise<void> {
  const open = await db
    .select({ id: dp.id, sessionId: dp.stripeSessionId, mode: dp.stripeMode })
    .from(dp)
    .where(and(eq(dp.userId, userId), eq(dp.status, "awaiting_payment"), isNotNull(dp.stripeSessionId), gt(dp.createdAt, new Date(now.getTime() - 2 * OPEN_MS))))
    .orderBy(desc(dp.createdAt))
    .limit(3);
  for (const p of open) {
    const stripe = stripeFor(p.mode);
    const s = stripe ? await retrieveCheckoutSession(stripe, p.sessionId!).catch(() => null) : null;
    if (s?.payment_status === "paid")
      await markPassPaid(db, stripeFor, p.id, { id: p.sessionId!, amount_total: s.amount_total, currency: s.currency, payment_intent: typeof s.payment_intent === "string" ? s.payment_intent : null }, now, p.mode);
  }
}
