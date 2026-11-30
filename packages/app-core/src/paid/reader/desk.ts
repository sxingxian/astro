import { and, eq, schema, sql, type AnyDb } from "@astro/db";
import { getSettings, type Mail } from "@astro/server";
import { readerAvailable } from "./checkout";

export type Mailer = (m: Mail) => Promise<void>;
export const noMail: Mailer = async () => {};

const H = 3_600_000;

/**
 * Sends a queued reading on: to the reader the person chose while that reader is still approved and taking
 * requests (`offered`, for `reader_accept_hours`), otherwise it stays in the open queue. Acts only on a `queued`
 * reading with no reader yet.
 */
export async function routeRequest(db: AnyDb, _mail: Mailer, readingId: string, now: Date): Promise<"offered" | "queued"> {
  const pr = schema.paidReading;
  const [r] = await db.select({ chosen: pr.chosenReaderId, userId: pr.userId }).from(pr).where(and(eq(pr.id, readingId), eq(pr.status, "queued"), sql`${pr.readerId} is null`));
  if (!r?.chosen || r.chosen === r.userId || !(await readerAvailable(db, r.chosen))) return "queued";
  const { reader_accept_hours: hours } = await getSettings(db, ["reader_accept_hours"] as const);
  const moved = await db
    .update(pr)
    .set({ status: "offered", offerUntil: new Date(now.getTime() + hours * H), progressAt: now })
    .where(and(eq(pr.id, readingId), eq(pr.status, "queued"), sql`${pr.readerId} is null`))
    .returning({ id: pr.id });
  return moved.length ? "offered" : "queued";
}

/**
 * A reader reading leaves the person's hands (paid with "reader picks", or the person's cards are all picked):
 * the deadline starts now, and the request goes to its reader or the queue. Only from `from`, so it happens once.
 */
export async function handOff(db: AnyDb, mail: Mailer, readingId: string, from: "awaiting_payment" | "picking", now: Date, paid?: { paymentIntent: string | null }): Promise<boolean> {
  const pr = schema.paidReading;
  const { reader_deadline_hours: hours } = await getSettings(db, ["reader_deadline_hours"] as const);
  const deadlineAt = new Date(now.getTime() + hours * H);
  const set = paid ? { status: "queued" as const, paidAt: now, paymentIntent: paid.paymentIntent, deadlineAt, progressAt: now } : { status: "queued" as const, pickedAt: now, deadlineAt, progressAt: now };
  const states = from === "awaiting_payment" ? sql`${pr.status} in ('awaiting_payment', 'expired')` : sql`${pr.status} = 'picking'`;
  const moved = await db.update(pr).set(set).where(and(eq(pr.id, readingId), eq(pr.kind, "reader"), states)).returning({ id: pr.id });
  if (!moved.length) return false;
  await routeRequest(db, mail, readingId, now);
  return true;
}
