import { and, asc, eq, gte, inArray, isNull, lt, lte, or, schema, sql, type AnyDb, type SQL } from "@astro/db";
import { pick } from "../draw/service";
import { challengeSweep } from "./challenge";
import { cardsPicked } from "./checkout";
import { autoPickPaidGuidance } from "./guidance";
import { tellPartner, untoldOrders } from "./partner";
import { readerSweep, type ReaderSweepResult } from "./reader/sweep";
import type { PipelineDeps } from "./pipeline";
import { noNotify, type Notify } from "./reader/desk";
import type { Send, StepMessage } from "./types";

const MIN = 60_000;
/** At most this many readings per run, so one run stays inside 10 ms of CPU and 50 outside calls. */
export const SWEEP_MAX = 20;

/**
 * Every 5 minutes (spec §5.7): closes unpaid readings after 1 hour, re-sends a step that's been quiet for 3 minutes,
 * refunds a reading with no progress for 15 minutes, retries a refund Stripe hasn't taken after 10 minutes, and picks
 * the cards for a reading left unpicked for 7 days.
 */
export async function sweep(
  deps: Pick<PipelineDeps, "db" | "send" | "sendMany" | "mail" | "appUrl" | "tellPartner">,
  now: Date
): Promise<{ expired: number; resent: number; refunded: number; retried: number; autoPicked: number; readers: ReaderSweepResult; challenges: number; partnerTold: number }> {
  const { db, send, sendMany } = deps;
  const notify = { mail: deps.mail, appUrl: deps.appUrl };
  const at = (ms: number) => new Date(now.getTime() - ms);
  const pr = schema.paidReading;
  let left = SWEEP_MAX;
  /** One update for a rule's due readings (oldest first, at most what's left of this run's budget). */
  const bulk = async (where: SQL | undefined, set: Partial<typeof pr.$inferInsert>, order = pr.progressAt) => {
    if (left <= 0) return [];
    const ids = db.select({ id: pr.id }).from(pr).where(where).orderBy(asc(order)).limit(left);
    const rows = await db.update(pr).set(set).where(and(inArray(pr.id, ids), where)).returning({ id: pr.id, step: pr.step, tries: pr.tries });
    left -= rows.length;
    return rows;
  };

  const expired = await bulk(and(eq(pr.status, "awaiting_payment"), lt(pr.createdAt, at(60 * MIN))), { status: "expired", progressAt: now }, pr.createdAt);
  const stuck = await bulk(and(eq(pr.status, "writing"), lt(pr.progressAt, at(15 * MIN))), { status: "refunding", refundReason: "stuck", step: null, progressAt: now });
  // Refunds that never reached Stripe, of either kind.
  const lost = await bulk(and(eq(pr.status, "refunding"), isNull(pr.refundId), lt(pr.progressAt, at(10 * MIN))), { progressAt: now });
  // A quiet step is sent again as it stands (same step and try): the step's compare-and-set ignores a duplicate.
  const quiet = await bulk(and(eq(pr.status, "writing"), lt(pr.progressAt, at(3 * MIN)), gte(pr.progressAt, at(15 * MIN))), { progressAt: now });
  const messages: StepMessage[] = [
    ...[...stuck, ...lost].map((r) => ({ readingId: r.id, step: "refund" as const, tries: 0 })),
    ...quiet.filter((r) => r.step).map((r) => ({ readingId: r.id, step: r.step!, tries: r.tries }))
  ];
  if (messages.length) await sendMany(messages);

  let autoPicked = 0;
  if (left > 0) {
    // A reader-picked request waits only for its guidance card, so Astro draws that after 24 hours (spec 2026-12-09 §6.4).
    const due = or(lt(pr.paidAt, at(7 * 24 * 60 * MIN)), and(eq(pr.kind, "reader"), eq(pr.pickedBy, "reader"), lt(pr.paidAt, at(24 * 60 * MIN))));
    const unpicked = await db.select({ id: pr.id }).from(pr).where(and(eq(pr.status, "picking"), due)).orderBy(asc(pr.paidAt)).limit(left);
    for (const r of unpicked) if (await autoPick(db, send, r.id, now, notify)) autoPicked += 1;
    left -= unpicked.length;
  }
  // The partner missed an outcome (a deploy, a lost call): told again, a few a run.
  let partnerTold = 0;
  if (deps.tellPartner) for (const id of await untoldOrders(db, now, Math.min(left, 5))) if (await tellPartner(db, deps.tellPartner, id, now)) partnerTold += 1;
  const readers = await readerSweep({ db, sendMany, mail: deps.mail, appUrl: deps.appUrl }, now, left);
  // Challenges: five bulk updates and one send, whatever is due; their own cap keeps the returned rows small.
  const challenges = await challengeSweep({ db, sendMany }, now, SWEEP_MAX);
  return { expired: expired.length, resent: quiet.length, refunded: stuck.length, retried: lost.length, autoPicked, readers, challenges, partnerTold };
}

/** A random position not picked yet. */
function randomUnpicked(size: number, taken: Set<number>): number {
  const free = Array.from({ length: size }, (_, i) => i).filter((i) => !taken.has(i));
  const r = new Uint32Array(1);
  crypto.getRandomValues(r);
  return free[r[0]! % free.length]!;
}

/** Picks the remaining cards (and the guidance card) at random for a reading left unpicked, then starts writing. */
export async function autoPick(db: AnyDb, send: Send, readingId: string, now: Date, notify: Notify = noNotify): Promise<boolean> {
  const [r] = await db
    .select({ userId: schema.paidReading.userId, partner: schema.paidReading.partnerSubject, sessionId: schema.paidReading.drawSessionId, timeZone: schema.paidReading.timeZone, spread: schema.paidReading.spread })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "picking")));
  if (!r) return false;
  await autoPickPaidGuidance(db, readingId, now);
  if (!r.sessionId) return cardsPicked(db, send, notify, readingId, now);
  const decks = await db.select({ stage: schema.drawDeck.stage, size: sql<number>`cardinality(${schema.drawDeck.order})`, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, r.sessionId));
  // A partner person's paid reading is picked as them (its draw is theirs, not an account's).
  const actor = r.userId ? { kind: "user" as const, userId: r.userId, timeZone: r.timeZone } : { kind: "partner" as const, subject: r.partner!, timeZone: r.timeZone };
  const want = r.spread === "one" ? 1 : r.spread === "celtic" ? 10 : 3;
  for (const stage of r.spread === "one" || r.spread === "celtic" ? (["single"] as const) : (["majors", "minors"] as const)) {
    const d = decks.find((x) => x.stage === stage);
    if (!d || (d.picks ?? []).length >= want) continue;
    const taken = new Set<number>(d.picks ?? []); // cards the person already turned stay theirs
    while (taken.size < want) taken.add(randomUnpicked(Number(d.size), taken));
    const out = await pick(db, actor, r.sessionId, stage, [...taken], now);
    if (out.status === "complete") break;
  }
  // An AI reading starts writing; a reader reading goes to its reader or the queue.
  return cardsPicked(db, send, notify, readingId, now);
}

/** How often the sweep runs: each sweep queues the next this many seconds later. */
export const SWEEP_EVERY_S = 300;
const lease = schema.sweepLease;

/**
 * Claims the next sweep: true for exactly one caller per 5 minutes (a little early is fine), so duplicate sweep
 * messages from restarts are dropped and there is only ever one chain.
 */
export async function claimSweep(db: AnyDb, now: Date): Promise<boolean> {
  const rows = await db
    .update(lease)
    .set({ nextAt: new Date(now.getTime() + SWEEP_EVERY_S * 1000) })
    .where(and(eq(lease.id, 1), lte(lease.nextAt, new Date(now.getTime() + 30_000))))
    .returning({ id: lease.id });
  return rows.length > 0;
}

/**
 * Called on paid activity (a checkout, a webhook, someone viewing their reading): if the sweep is more than a minute
 * overdue, its chain has stopped (a lost message, a deploy), so this starts it again. A running chain is left alone.
 */
export async function nudgeSweep(db: AnyDb, sendSweep: (delaySeconds: number) => Promise<void>, now: Date): Promise<void> {
  const [row] = await db.select({ nextAt: lease.nextAt }).from(lease).where(eq(lease.id, 1));
  if (row && row.nextAt.getTime() < now.getTime() - 60_000) await sendSweep(0);
}
