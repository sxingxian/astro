import { and, count, eq, gte, inArray, isNull, lt, or, schema, sql, type AnyDb } from "@astro/db";
import type { Draft } from "./replies";
import { screenQuestion } from "./screen";
import { aiReady } from "./services";
import type { Send } from "./types";

/**
 * A partner's paid AI insight (spec 2026-12-10): the AI reading of a partner person's finished free reading, paid in
 * Telegram Stars on the partner's side. Astro runs its usual writer and two checkers; there's no Stripe and no email.
 * The partner is told when it's ready or refunded (it fetches the result itself) and refunds the Stars on a refund.
 */

/** Insights a partner person can order in 24 hours (refunded ones don't count). */
export const PARTNER_INSIGHTS_PER_DAY = 10;
/** The question's limit: the same as the app's (paid_reading_question_check). */
export const PARTNER_QUESTION_MAX = 280;

export type InsightRefusal = "paused" | "not_found" | "not_complete" | "exists" | "limit" | "support";
export type InsightStatus = "writing" | "ready" | "refunded";

const pr = schema.paidReading;
const ds = schema.drawSession;
const DAY_MS = 24 * 60 * 60_000;

/** The person's finished reading, if it's theirs. */
async function ownSession(db: AnyDb, subject: string, sessionId: string) {
  const [s] = await db
    .select({ id: ds.id, status: ds.status, spread: ds.spread, timeZone: ds.timeZone, localDay: ds.localDay })
    .from(ds)
    .where(and(eq(ds.id, sessionId), eq(ds.partnerSubject, subject)));
  return s ?? null;
}

/**
 * Whether this person may buy an insight on this reading now, before the partner takes any payment. Checked again
 * when the order arrives (`orderInsight`), since things can change while they pay.
 */
export async function quoteInsight(db: AnyDb, subject: string, sessionId: string, question: string, now: Date, charge?: string): Promise<{ ok: true } | { ok: false; refused: InsightRefusal }> {
  const no = (refused: InsightRefusal) => ({ ok: false as const, refused });
  if (screenQuestion(question) === "support") return no("support");
  const s = await ownSession(db, subject, sessionId);
  if (!s) return no("not_found");
  if (s.status !== "complete" || (s.spread !== "one" && s.spread !== "three")) return no("not_complete");
  const live = inArray(pr.status, ["writing", "ready"]);
  const [[same], [today]] = await Promise.all([
    // One insight per reading: another order (a different charge) that's writing or ready already covers it.
    db.select({ n: count() }).from(pr).where(and(eq(pr.drawSessionId, sessionId), eq(pr.partnerSubject, subject), live, charge ? sql`${pr.partnerCharge} <> ${charge}` : undefined)),
    db.select({ n: count() }).from(pr).where(and(eq(pr.partnerSubject, subject), live, gte(pr.createdAt, new Date(now.getTime() - DAY_MS))))
  ]);
  if ((same?.n ?? 0) > 0) return no("exists");
  if ((today?.n ?? 0) >= PARTNER_INSIGHTS_PER_DAY) return no("limit");
  if (!(await aiReady(db, now))) return no("paused");
  return { ok: true };
}

/**
 * The partner was paid: start writing. Idempotent on the charge id (a repeated call returns the same order). A
 * refusal here means nothing was started, so the partner refunds the payment at once.
 */
export async function orderInsight(
  deps: { db: AnyDb; send: Send; now: Date },
  subject: string,
  input: { sessionId: string; question: string; charge: string; stars: number }
): Promise<{ ok: true; orderId: string; status: InsightStatus } | { ok: false; refused: InsightRefusal }> {
  const { db, now } = deps;
  const existing = async () => {
    const [r] = await db.select({ id: pr.id, status: pr.status, subject: pr.partnerSubject }).from(pr).where(eq(pr.partnerCharge, input.charge));
    return r && r.subject === subject ? { ok: true as const, orderId: r.id, status: statusOf(r.status) } : null;
  };
  const before = await existing();
  if (before) return before;
  const question = input.question.trim();
  const quote = await quoteInsight(db, subject, input.sessionId, question, now, input.charge);
  if (!quote.ok) return quote;
  const s = (await ownSession(db, subject, input.sessionId))!;
  const [row] = await db
    .insert(pr)
    .values({
      userId: null,
      partnerSubject: subject,
      partnerCharge: input.charge,
      kind: "ai",
      spread: s.spread as "one" | "three",
      question,
      currency: "xtr",
      amountMinor: input.stars,
      // Never Stripe: "live" only because the column needs a mode; nothing reads it for a partner's order.
      stripeMode: "live",
      status: "writing",
      step: "write",
      tries: 0,
      drawSessionId: s.id,
      timeZone: s.timeZone,
      localDay: s.localDay,
      locale: "en",
      held: false,
      createdAt: now,
      paidAt: now,
      pickedAt: now,
      progressAt: now
    })
    .onConflictDoNothing({ target: pr.partnerCharge })
    .returning({ id: pr.id });
  // Lost a race with the same order (fine: that one stands), or the charge id is another person's (refused).
  if (!row) return (await existing()) ?? { ok: false, refused: "exists" };
  await deps.send({ readingId: row.id, step: "write", tries: 0 });
  return { ok: true, orderId: row.id, status: "writing" };
}

const statusOf = (s: string): InsightStatus => (s === "ready" ? "ready" : s === "refunding" || s === "refunded" ? "refunded" : "writing");

/** An order's outcome for its person: the checked insight once ready, or that it was refunded and why. */
export async function insightStatus(db: AnyDb, subject: string, orderId: string): Promise<{ orderId: string; status: InsightStatus; stars: number; charge: string; insight: Draft | null; refundReason: string | null } | null> {
  const [r] = await db
    .select({ status: pr.status, draft: pr.draft, stars: pr.amountMinor, charge: pr.partnerCharge, refundReason: pr.refundReason })
    .from(pr)
    .where(and(eq(pr.id, orderId), eq(pr.partnerSubject, subject)));
  if (!r) return null;
  const status = statusOf(r.status);
  return { orderId, status, stars: r.stars, charge: r.charge ?? "", insight: status === "ready" ? (r.draft as Draft | null) : null, refundReason: status === "refunded" ? r.refundReason : null };
}

/** Tells the partner an order is ready or refunded. True once it has heard (it then asks for the outcome itself). */
export type TellPartner = (orderId: string) => Promise<boolean>;

/** Tells the partner about one order and records that it heard, so the sweep doesn't ask again. Never throws. */
export async function tellPartner(db: AnyDb, tell: TellPartner | undefined, orderId: string, now: Date): Promise<boolean> {
  if (!tell) return false;
  const heard = await tell(orderId).catch(() => false);
  if (heard) await db.update(pr).set({ partnerToldAt: now }).where(and(eq(pr.id, orderId), isNull(pr.partnerToldAt)));
  return heard;
}

/** Orders whose outcome the partner hasn't heard yet, a minute or more after it was reached (the sweep retries them). */
export async function untoldOrders(db: AnyDb, now: Date, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  const before = new Date(now.getTime() - 60_000);
  const rows = await db
    .select({ id: pr.id })
    .from(pr)
    .where(and(sql`${pr.partnerSubject} is not null`, isNull(pr.partnerToldAt), or(and(eq(pr.status, "ready"), lt(pr.readyAt, before)), and(eq(pr.status, "refunded"), lt(pr.refundedAt, before)))))
    .limit(limit);
  return rows.map((r) => r.id);
}

/**
 * Forget: a partner person's finished orders keep only their payment record (stars, status, dates), as the app keeps
 * payments; the question and the insight go. An order still being written is left to finish first.
 */
export async function forgetPartnerOrders(db: AnyDb, subject: string): Promise<number> {
  const rows = await db
    .update(pr)
    .set({ question: "", draft: null, checks: null })
    .where(and(eq(pr.partnerSubject, subject), inArray(pr.status, ["ready", "refunded", "refunding"])))
    .returning({ id: pr.id });
  return rows.length;
}
