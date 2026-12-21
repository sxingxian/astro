import { and, desc, eq, inArray, or, schema, sql, type Db, type SQL } from "@astro/db";
import { can, HttpError, manualRefundEmail, type AuditEntry, type EmailT, type Mail, type Role } from "@astro/server";
import { ownerEmail } from "./ai";
import { money } from "./money";

/**
 * What staff may see about a paid reading: who, what, how much and where it is. Never the question, the reading or
 * the checks; the database grant for the portal enforces the same.
 */
export interface OrderRow {
  id: string;
  email: string;
  kind: "ai" | "reader";
  spread: "one" | "three" | "celtic" | null;
  /** tarot, or a Zi Wei reading (Part C2) with its scope instead of a spread. */
  service: "tarot" | "ziwei" | "oracle";
  ziweiScope: "decade" | "year" | "question" | "chart" | "pair" | null;
  /** xtr: Telegram Stars, a partner's order (spec 2026-12-10). */
  currency: "sgd" | "usd" | "xtr";
  amountMinor: number;
  /** Paid in Stripe's test mode (no real money) or live mode. */
  stripeMode: "test" | "live";
  status: (typeof schema.PAID_STATUSES)[number];
  refundReason: (typeof schema.REFUND_REASONS)[number] | null;
  problem: { kind: string; at: string } | null;
  /** Each failed AI try on an AI reading: when, which step, which company and why. Never the reply. */
  failures: Failure[];
  /** The card was only held at checkout; capturedAt says when it was charged (never, for a hold that was let go). */
  held: boolean;
  capturedAt: Date | null;
  createdAt: Date;
  paidAt: Date | null;
  readyAt: Date | null;
  refundedAt: Date | null;
  /** Reader readings: the reader's approved name (or their email while it has none), once one holds it. */
  readerName: string | null;
  readerId: string | null;
  /** An AI reading of a draw the person logged from their own deck. */
  ownDeck: boolean;
  /** A real reader's reading with a guidance card: only readers who read oracle cards can take it. */
  guidance: boolean;
}

export type Failure = { at: string; step: string; company: string; failure: string; error: string };

export interface OrderDeps {
  /** Hands the refund to the app's queue; astro-api makes the Stripe refund. */
  send: (m: { readingId: string; step: "refund"; tries: number }) => Promise<void>;
  sendMail: (m: Mail) => Promise<void>;
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
  emailT?: EmailT;
}

type Staff = { id: string; role: Role; email: string };
const PAGE = 25;
// Paid and not yet refunding: AI readings while picked, written or ready; reader readings at any stage with a reader.
const REFUNDABLE = ["picking", "writing", "ready", "offered", "queued", "claimed", "reader_picking", "checking", "follow_up", "answered"] as const;

const p = schema.paidReading;
const columns = {
  id: p.id,
  // A partner's order has no Astro account: it shows as "Telegram", the partner's random id never shown.
  email: sql<string>`coalesce(${schema.user.email}, 'Telegram (Metadosi)')`,
  kind: p.kind,
  spread: p.spread,
  service: p.service,
  ziweiScope: p.ziweiScope,
  currency: p.currency,
  amountMinor: p.amountMinor,
  stripeMode: p.stripeMode,
  status: p.status,
  refundReason: p.refundReason,
  problem: p.problem,
  failures: p.failures,
  held: p.held,
  capturedAt: p.capturedAt,
  createdAt: p.createdAt,
  paidAt: p.paidAt,
  readyAt: p.readyAt,
  refundedAt: p.refundedAt,
  readerName: sql<string | null>`(select coalesce(rp.display_name, ru.email) from "user" ru left join reader_profile rp on rp.user_id = ru.id where ru.id = ${p.readerId})`,
  readerId: p.readerId,
  ownDeck: sql<boolean>`exists (select 1 from draw_session d where d.id = ${p.drawSessionId} and d.source = 'own_deck')`,
  guidance: sql<boolean>`exists (select 1 from guidance_card g where g.paid_reading_id = "paid_reading"."id")`
};

function allow(staff: Staff, action: "orders.view" | "orders.refund") {
  if (!can(staff.role, action)) throw new HttpError(403, "forbidden");
}

/** Only the kind and time of a reported problem; the person's note stays with the reading. */
const shape = (r: Omit<OrderRow, "problem" | "failures"> & { problem: unknown; failures: unknown }): OrderRow => {
  const pr = r.problem as { kind?: unknown; at?: unknown } | null;
  const failures = (Array.isArray(r.failures) ? r.failures : []).map((f: Record<string, unknown>) => ({ at: String(f.at ?? ""), step: String(f.step ?? ""), company: String(f.company ?? ""), failure: String(f.failure ?? ""), error: String(f.error ?? "") }));
  return { ...r, problem: pr && typeof pr.kind === "string" ? { kind: pr.kind, at: String(pr.at ?? "") } : null, failures };
};

/** Newest first, 25 a page. Filter by status, service (Tarot, Oracle, Zi Wei) or the person's exact email. */
export async function listOrders(db: Db, staff: Staff, q: { status?: OrderRow["status"]; service?: OrderRow["service"]; email?: string; cursor?: string }): Promise<{ items: OrderRow[]; nextCursor: string | null }> {
  allow(staff, "orders.view");
  const conds: SQL[] = [];
  if (q.status) conds.push(eq(p.status, q.status));
  if (q.service) conds.push(eq(p.service, q.service));
  if (q.email) conds.push(sql`lower(${schema.user.email}) = lower(${q.email.trim()})`);
  if (q.cursor) {
    const [at, id] = q.cursor.split("|");
    const when = new Date(at ?? "");
    if (!id || Number.isNaN(when.getTime())) throw new HttpError(400, "bad_cursor");
    conds.push(or(sql`${p.createdAt} < ${when.toISOString()}`, and(eq(p.createdAt, when), sql`${p.id} < ${id}`))!);
  }
  const rows = await db
    .select(columns)
    .from(p)
    .leftJoin(schema.user, eq(schema.user.id, p.userId))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(p.createdAt), desc(p.id))
    .limit(PAGE + 1);
  const items = rows.slice(0, PAGE).map(shape);
  const last = items[PAGE - 1];
  return { items, nextCursor: rows.length > PAGE && last ? `${last.createdAt.toISOString()}|${last.id}` : null };
}

export async function getOrder(db: Db, staff: Staff, id: string): Promise<OrderRow | null> {
  allow(staff, "orders.view");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [r] = await db.select(columns).from(p).leftJoin(schema.user, eq(schema.user.id, p.userId)).where(eq(p.id, id));
  return r ? shape(r) : null;
}

/**
 * A refund made by staff (the route checks the authenticator code). Marks the reading as refunding, hands it to the
 * app's queue to refund at Stripe, records it and tells the owner. A reading not paid, or already refunding, is refused.
 */
export async function refundOrder(db: Db, deps: OrderDeps, staff: Staff, id: string, reason: string, now: Date): Promise<void> {
  allow(staff, "orders.refund");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "not_found");
  const [r] = await db
    .update(p)
    .set({ status: "refunding", refundReason: "manual", progressAt: now })
    .where(and(eq(p.id, id), inArray(p.status, [...REFUNDABLE])))
    .returning({ id: p.id, userId: p.userId, currency: p.currency, amountMinor: p.amountMinor });
  if (!r) throw new HttpError(409, "not_refundable");
  await deps.send({ readingId: r.id, step: "refund", tries: 0 });
  await deps.audit({ action: "order.refund", entity: "paid_reading", entityId: r.id, summary: { readingId: r.id, amount: r.amountMinor, currency: r.currency, reason } });
  // A partner's order has no person here: its partner is told by the refund step and refunds the Stars.
  const [person] = r.userId ? await db.select({ email: schema.user.email }).from(schema.user).where(eq(schema.user.id, r.userId)) : [];
  const to = await ownerEmail(db);
  if (to) await deps.sendMail(manualRefundEmail(to, { amount: money(r.currency, r.amountMinor), account: person?.email ?? "", by: staff.email, reason, at: now }, deps.emailT));
}

/** A Daily pass as staff see it (Numbers Part B3): no Stripe session or refund ids, never anything the pass opened. */
export interface PassRow {
  id: string;
  email: string;
  days: number;
  status: (typeof schema.PASS_STATUSES)[number];
  currency: "sgd" | "usd";
  amountMinor: number;
  stripeMode: "test" | "live";
  paymentIntent: string | null;
  startsOn: string | null;
  endsOn: string | null;
  createdAt: Date;
}

/** The 25 newest Daily passes that reached Stripe's payment (unpaid checkouts left out), optionally one person's. */
export async function listPasses(db: Db, staff: Staff, q: { email?: string }): Promise<PassRow[]> {
  allow(staff, "orders.view");
  const d = schema.dailyPass;
  return db
    .select({ id: d.id, email: schema.user.email, days: d.days, status: d.status, currency: d.currency, amountMinor: d.amountMinor, stripeMode: d.stripeMode, paymentIntent: d.paymentIntent, startsOn: d.startsOn, endsOn: d.endsOn, createdAt: d.createdAt })
    .from(d)
    .innerJoin(schema.user, eq(schema.user.id, d.userId))
    .where(and(inArray(d.status, ["paid", "refunding", "refunded"]), q.email ? sql`lower(${schema.user.email}) = lower(${q.email.trim()})` : undefined))
    .orderBy(desc(d.createdAt), desc(d.id))
    .limit(PAGE);
}
