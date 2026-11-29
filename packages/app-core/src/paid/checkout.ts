import { and, eq, gte, inArray, schema, sql, type AnyDb } from "@astro/db";
import { localDay, nextLocalMidnight } from "@astro/draw";
import { createCheckoutSession, expireCheckoutSession, getSettings, retrieveCheckoutSession, pickServices, StripeError, validateRoles, type RoleService, type Slot, type StripeConfig } from "@astro/server";
import { currencyFor, type Currency } from "./money";
import { screenQuestion } from "./screen";

export type Spread = "one" | "three";

export interface AskOptions {
  currency: Currency;
  prices: { one: number | null; three: number | null };
  state: "open" | "paused" | "limit";
  limit: number;
  /** When the daily limit resets: the next local midnight. */
  resetsAt: string;
}

const OPEN_MS = 30 * 60_000;
/** Readings that count towards the daily limit: paid and not refunded. */
const COUNTED = ["picking", "writing", "ready", "refunding"] as const;

/** The AI setup can run a reading now: a valid role setup, and three usable companies at this moment. */
export async function aiReady(db: AnyDb, now: Date): Promise<boolean> {
  const [slots, services] = await Promise.all([
    db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot),
    db
      .select({ id: schema.aiService.id, name: schema.aiService.name, company: schema.aiService.company, enabled: schema.aiService.enabled, lastTestOk: schema.aiService.lastTestOk, cooldownUntil: schema.aiService.cooldownUntil })
      .from(schema.aiService)
  ]);
  return validateRoles(slots as Slot[], services as RoleService[]).ok && pickServices(slots as Slot[], services as RoleService[], now) !== null;
}

async function usedToday(db: AnyDb, userId: string, day: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.userId, userId), eq(schema.paidReading.localDay, day), inArray(schema.paidReading.status, [...COUNTED])));
  return Number(row?.n ?? 0);
}

/** What the Ask screen shows: the person's currency, the price per spread, and whether they can pay now. */
export async function askOptions(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, paidReady: boolean): Promise<AskOptions> {
  const currency = currencyFor(country);
  const day = localDay(now, tz);
  const [settings, prices, used, ready] = await Promise.all([
    getSettings(db, ["ai_reading_on_sale", "ai_per_person_per_day"] as const),
    db
      .select({ spread: schema.price.spread, amountMinor: schema.price.amountMinor, stripePriceId: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, "ai_reading"), eq(schema.price.currency, currency))),
    usedToday(db, userId, day),
    paidReady ? aiReady(db, now) : Promise.resolve(false)
  ]);
  const priceOf = (s: Spread) => prices.find((p) => p.spread === s && p.stripePriceId)?.amountMinor ?? null;
  const limit = settings.ai_per_person_per_day;
  const open = paidReady && settings.ai_reading_on_sale && ready && (priceOf("one") !== null || priceOf("three") !== null);
  return { currency, prices: { one: priceOf("one"), three: priceOf("three") }, state: !open ? "paused" : used >= limit ? "limit" : "open", limit, resetsAt: nextLocalMidnight(now, tz).toISOString() };
}

export interface CheckoutInput {
  userId: string;
  email: string;
  question: string;
  spread: Spread;
  country: string | null;
  tz: string;
}

/**
 * Starts paying for one question: checks it can be sold right now, saves the reading at the price for the person's
 * currency, and opens Stripe's checkout for it. An open checkout for the same question and spread is reused; one for
 * a different question is closed at Stripe first, so only one can ever be paid.
 */
export async function startCheckout(
  deps: { db: AnyDb; stripe: StripeConfig | null; appUrl: string; now: Date },
  input: CheckoutInput
): Promise<{ url: string } | { refused: "support" | "paused" | "limit" }> {
  const { db, now } = deps;
  const question = input.question.trim();
  if (screenQuestion(question) === "support") return { refused: "support" };
  if (!deps.stripe) return { refused: "paused" };
  const options = await askOptions(db, input.userId, input.country, input.tz, now, true);
  if (options.state !== "open") return { refused: options.state };
  const amount = options.prices[input.spread];
  if (amount === null) return { refused: "paused" };

  const open = await db
    .select({ id: schema.paidReading.id, question: schema.paidReading.question, spread: schema.paidReading.spread, sessionId: schema.paidReading.stripeSessionId, currency: schema.paidReading.currency })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.userId, input.userId), eq(schema.paidReading.status, "awaiting_payment"), gte(schema.paidReading.createdAt, new Date(now.getTime() - OPEN_MS))));
  for (const o of open) {
    if (o.sessionId && o.question === question && o.spread === input.spread && o.currency === options.currency) {
      const reused = await reuse(deps.stripe, o.sessionId);
      if (reused) return { url: reused };
    }
    if (o.sessionId) {
      try {
        await expireCheckoutSession(deps.stripe, o.sessionId);
      } catch (e) {
        // Already completed or already closed: leave it to the webhook; never offer a second payment beside it.
        if (!(e instanceof StripeError)) throw e;
        if (e.code !== "checkout_session_expired" && e.status !== 404) return { refused: "paused" };
      }
    }
    await db.update(schema.paidReading).set({ status: "expired", progressAt: now }).where(and(eq(schema.paidReading.id, o.id), eq(schema.paidReading.status, "awaiting_payment")));
  }

  const priceId = (
    await db
      .select({ id: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, "ai_reading"), eq(schema.price.spread, input.spread), eq(schema.price.currency, options.currency)))
  )[0]?.id;
  if (!priceId) return { refused: "paused" };
  const [row] = await db
    .insert(schema.paidReading)
    .values({ userId: input.userId, spread: input.spread, question, currency: options.currency, amountMinor: amount, timeZone: input.tz, localDay: localDay(now, input.tz), createdAt: now, progressAt: now })
    .returning({ id: schema.paidReading.id });
  const id = row!.id;
  const session = await createCheckoutSession(
    deps.stripe,
    {
      mode: "payment",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: id,
      metadata: { reading_id: id },
      customer_email: input.email,
      success_url: `${deps.appUrl}/ask/${id}`,
      cancel_url: `${deps.appUrl}/ask?cancelled=1`,
      expires_at: Math.floor(now.getTime() / 1000) + OPEN_MS / 1000
    },
    `checkout-${id}`
  );
  await db.update(schema.paidReading).set({ stripeSessionId: session.id }).where(eq(schema.paidReading.id, id));
  return { url: session.url ?? "" };
}

/** The checkout page of an open session, if Stripe still has it open. */
async function reuse(cfg: StripeConfig, sessionId: string): Promise<string | null> {
  try {
    const s = await retrieveCheckoutSession(cfg, sessionId);
    return s.payment_status !== "paid" && s.url ? s.url : null;
  } catch {
    return null;
  }
}
