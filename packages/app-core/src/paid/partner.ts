import { and, count, eq, gte, inArray, isNull, lt, or, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import type { DrawDeckId } from "@astro/cards";
import { localDay } from "@astro/draw";
import { getSettings } from "@astro/server";
import { newDecks } from "../draw/service";
import { startWriting } from "./checkout";
import type { Draft } from "./replies";
import { screenQuestion } from "./screen";
import { aiReady } from "./services";
import type { Send } from "./types";

/**
 * A partner's paid reading (spec 2026-12-10, revised): a partner person asks a question, picks 1 or 3 cards and pays in
 * Telegram Stars on the partner's side, or uses a reading they bought from the partner by card (11 Dec). Astro then shuffles a new deck for it (a `paid` draw, not the free daily one),
 * the person picks through the partner, and Astro runs its usual writer and two checkers; there's no Stripe and no
 * email. The partner is told when it's ready or refunded (it fetches the result itself) and refunds the Stars on a refund.
 */

/** Paid readings a partner person can order in 24 hours (refunded ones don't count). */
export const PARTNER_INSIGHTS_PER_DAY = 10;
/** The question's limit: the same as the app's (paid_reading_question_check). */
export const PARTNER_QUESTION_MAX = 280;

export type InsightRefusal = "paused" | "limit" | "support" | "exists";
export type InsightStatus = "picking" | "writing" | "ready" | "refunded";
export type PartnerSpread = "one" | "three";
/**
 * How the partner was paid for a reading: Telegram Stars (xtr, whole Stars; the charge is Telegram's charge id), or a
 * reading the person bought from the partner by card (sgd or usd cents, that reading's share of the pack price; the charge
 * is the partner's credit-use id, mdc_…). Either way Astro never takes or returns the money: the partner does.
 */
export type PartnerPaid = { currency: "xtr" | "sgd" | "usd"; minor: number };

const pr = schema.paidReading;
const DAY_MS = 24 * 60 * 60_000;

/**
 * Whether this person may buy a paid reading now, before the partner takes any payment. Checked again when the order
 * arrives (`orderInsight`), since things can change while they pay.
 */
export async function quoteInsight(db: AnyDb, subject: string, question: string, now: Date): Promise<{ ok: true } | { ok: false; refused: InsightRefusal }> {
  const no = (refused: InsightRefusal) => ({ ok: false as const, refused });
  if (screenQuestion(question) === "support") return no("support");
  const [today] = await db
    .select({ n: count() })
    .from(pr)
    .where(and(eq(pr.partnerSubject, subject), inArray(pr.status, ["picking", "writing", "ready"]), gte(pr.createdAt, new Date(now.getTime() - DAY_MS))));
  if ((today?.n ?? 0) >= PARTNER_INSIGHTS_PER_DAY) return no("limit");
  if (!(await aiReady(db, now))) return no("paused");
  return { ok: true };
}

/**
 * The partner was paid: shuffle a new deck for the reading, which waits for the person's picks. Idempotent on the
 * charge id (a repeated call returns the same order). A refusal means nothing was started, so the partner refunds at once.
 */
export async function orderInsight(
  db: AnyDb,
  subject: string,
  input: { spread: PartnerSpread; question: string; charge: string; paid: PartnerPaid; deck: DrawDeckId; timeZone: string },
  now: Date
): Promise<{ ok: true; orderId: string; sessionId: string; status: InsightStatus } | { ok: false; refused: InsightRefusal }> {
  const existing = async () => {
    const [r] = await db.select({ id: pr.id, status: pr.status, subject: pr.partnerSubject, sessionId: pr.drawSessionId }).from(pr).where(eq(pr.partnerCharge, input.charge));
    return r && r.subject === subject ? { ok: true as const, orderId: r.id, sessionId: r.sessionId ?? "", status: statusOf(r.status) } : null;
  };
  const before = await existing();
  if (before) return before;
  const question = input.question.trim();
  const quote = await quoteInsight(db, subject, question, now);
  if (!quote.ok) return quote;
  const { reversal_rate: rate } = await getSettings(db, ["reversal_rate"] as const);
  const decks = JSON.stringify(await newDecks(input.spread, rate, input.deck));
  const day = localDay(now, input.timeZone);
  const at = now.toISOString();
  // The order, its paid draw and the draw's decks in one statement. A second order with the same charge does nothing.
  const [row] = rowsOf<{ id: string; session_id: string }>(
    await db.execute(sql`
      with r as (
        insert into paid_reading (partner_subject, partner_charge, kind, spread, question, currency, amount_minor, stripe_mode, status,
          draw_session_id, time_zone, local_day, locale, held, created_at, paid_at, progress_at)
        values (${subject}, ${input.charge}, 'ai', ${input.spread}, ${question}, ${input.paid.currency}, ${input.paid.minor}, 'live', 'picking',
          gen_random_uuid(), ${input.timeZone}, ${day}::date, 'en', false, ${at}::timestamptz, ${at}::timestamptz, ${at}::timestamptz)
        on conflict (partner_charge) do nothing
        returning id, draw_session_id
      ), s as (
        insert into draw_session (id, partner_subject, spread, local_day, time_zone, status, kind, deck, created_at)
        select draw_session_id, ${subject}, ${input.spread}, ${day}::date, ${input.timeZone}, 'picking', 'paid', ${input.deck}, ${at}::timestamptz from r
        returning id
      ), k as (
        insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
        select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
        from s, jsonb_to_recordset(${decks}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text)
      )
      select id, draw_session_id as session_id from r`)
  );
  // Lost a race with the same order (fine: that one stands), or the charge id is another person's (refused).
  if (!row) return (await existing()) ?? { ok: false, refused: "exists" };
  return { ok: true, orderId: row.id, sessionId: row.session_id, status: "picking" };
}

/** After a pick: once every card of a partner's paid reading is picked, it starts writing. */
export async function partnerCardsPicked(db: AnyDb, send: Send, subject: string, sessionId: string, now: Date): Promise<void> {
  const [r] = await db.select({ id: pr.id }).from(pr).where(and(eq(pr.drawSessionId, sessionId), eq(pr.partnerSubject, subject), eq(pr.status, "picking")));
  if (r) await startWriting(db, send, r.id, now);
}

const statusOf = (s: string): InsightStatus => (s === "ready" ? "ready" : s === "refunding" || s === "refunded" ? "refunded" : s === "picking" ? "picking" : "writing");

/** An order's outcome for its person: the checked insight once ready, or that it was refunded and why. */
export async function insightStatus(db: AnyDb, subject: string, orderId: string): Promise<{ orderId: string; sessionId: string | null; status: InsightStatus; stars: number; charge: string; insight: Draft | null; refundReason: string | null } | null> {
  const [r] = await db
    .select({ status: pr.status, draft: pr.draft, stars: pr.amountMinor, charge: pr.partnerCharge, refundReason: pr.refundReason, sessionId: pr.drawSessionId })
    .from(pr)
    .where(and(eq(pr.id, orderId), eq(pr.partnerSubject, subject)));
  if (!r) return null;
  const status = statusOf(r.status);
  return { orderId, sessionId: r.sessionId, status, stars: r.stars, charge: r.charge ?? "", insight: status === "ready" ? (r.draft as Draft | null) : null, refundReason: status === "refunded" ? r.refundReason : null };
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
 * payments; the question and the insight go, and a Zi Wei order's sealed chart is replaced with random bytes nobody can
 * open (the column can't be empty for a Zi Wei row). An order still being written, or waiting for its payment, is left
 * to finish first.
 */
export async function forgetPartnerOrders(db: AnyDb, subject: string): Promise<number> {
  const rows = await db
    .update(pr)
    .set({
      question: "",
      draft: null,
      checks: null,
      ziweiSealed: sql`case when ${pr.service} = 'ziwei' then decode(md5(random()::text) || md5(random()::text), 'hex') else ${pr.ziweiSealed} end`
    })
    .where(and(eq(pr.partnerSubject, subject), inArray(pr.status, ["ready", "refunded", "refunding", "expired"])))
    .returning({ id: pr.id });
  return rows.length;
}

/* ---------- Zi Wei AI readings for a partner person (Metadosi step 3, 11 Dec) ---------- */

export type ZiweiPartnerScope = "decade" | "year" | "question";

/**
 * Whether a partner person may order a Zi Wei AI reading now, before any invoice: the question passes the safety
 * screen, Zi Wei AI readings are on sale in Astro, the AI services are up, and the shared partner limit isn't reached.
 */
export async function quoteZiwei(db: AnyDb, subject: string, scope: ZiweiPartnerScope, question: string, now: Date): Promise<{ ok: true } | { ok: false; refused: InsightRefusal }> {
  if (scope === "question" && (!question.trim() || screenQuestion(question) === "support")) return { ok: false, refused: "support" };
  const { ziwei_ai_on_sale: onSale } = await getSettings(db, ["ziwei_ai_on_sale"] as const);
  if (!onSale) return { ok: false, refused: "paused" };
  return quoteInsight(db, subject, scope === "question" ? question : "decade", now);
}

/**
 * A Zi Wei order waiting for its Stars: the chart (sealed, as the app seals one) and today's timing, from the person's
 * phone. Payment then comes through the partner (`payPartnerZiwei`); unpaid ones expire after an hour like any checkout.
 */
export async function createPartnerZiwei(
  db: AnyDb,
  subject: string,
  input: { orderId: string; scope: ZiweiPartnerScope; question: string; sealed: Uint8Array; stars: number; timeZone: string; locale: "en" | "zh" },
  now: Date
): Promise<void> {
  await db.insert(pr).values({
    id: input.orderId,
    partnerSubject: subject,
    kind: "ai",
    service: "ziwei",
    ziweiScope: input.scope,
    ziweiSealed: input.sealed,
    spread: null,
    question: input.scope === "question" ? input.question.trim() : "",
    currency: "xtr",
    amountMinor: input.stars,
    stripeMode: "live",
    timeZone: input.timeZone,
    localDay: localDay(now, input.timeZone),
    locale: input.locale,
    held: false,
    createdAt: now,
    progressAt: now
  });
}

/**
 * The partner was paid for a Zi Wei order: it goes straight to writing (no cards). Idempotent on the charge id; refused
 * when the order isn't this person's, isn't waiting for this payment, or the charge belongs to another order.
 */
export async function payPartnerZiwei(
  db: AnyDb,
  send: Send,
  subject: string,
  input: { orderId: string; charge: string; stars: number },
  now: Date
): Promise<{ ok: true; status: InsightStatus } | { ok: false; refused: "exists" | "not_found" }> {
  const [had] = await db.select({ id: pr.id, status: pr.status, subject: pr.partnerSubject }).from(pr).where(eq(pr.partnerCharge, input.charge));
  if (had) return had.id === input.orderId && had.subject === subject ? { ok: true, status: statusOf(had.status) } : { ok: false, refused: "exists" };
  const moved = await db
    .update(pr)
    .set({ partnerCharge: input.charge, status: "writing", step: "write", tries: 0, paidAt: now, progressAt: now })
    .where(and(eq(pr.id, input.orderId), eq(pr.partnerSubject, subject), eq(pr.service, "ziwei"), eq(pr.amountMinor, input.stars), inArray(pr.status, ["awaiting_payment", "expired"]), isNull(pr.partnerCharge)))
    .returning({ id: pr.id });
  if (!moved.length) return { ok: false, refused: "not_found" };
  await send({ readingId: input.orderId, step: "write", tries: 0 });
  return { ok: true, status: "writing" };
}
