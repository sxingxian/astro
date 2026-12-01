import { and, desc, eq, inArray, isNotNull, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { getSetting, noContact } from "@astro/server";

/**
 * Verified reviews of real readers (Plan 5 Part 3): one per delivered reader reading, from the person who received
 * it, within 30 days. Stars 1–5 and, while the portal allows comments, up to 280 characters. Anonymous to everyone,
 * the reader included; an average shows only from 3 reviews, so a single review can't be traced to its writer.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REVIEW_DAYS = 30;
export const MIN_REVIEWS = 3;
const NEWEST = 20;

const EMAIL = /[\w.+-]+\s*(?:@|\(at\)|\[at\]|\s+at\s+)\s*[\w-]+(?:\s*(?:\.|\(dot\)|\[dot\]|\s+dot\s+)\s*[\w-]+)*\s*(?:\.|\(dot\)|\[dot\]|\s+dot\s+)\s*[a-z]{2,}\b/i;
const URL_LIKE = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|sg|io|me|co|ly|app|xyz|info|biz|link|gg|tv|us|uk|au|my|page|site|online)(?:\/|\b)/i;
const HANDLE = /(?:^|\s)@[a-z0-9_.]{3,}/i;
const PHONE = /\+?\d[\d\s().-]{6,}\d/g;
/** Zero-width, direction-changing and control characters: refused rather than stripped, so nothing is hidden. */
// eslint-disable-next-line no-control-regex -- matching control characters is the point
const HIDDEN = /[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/;

/**
 * A link, an email address, a social handle or a phone number (8+ digits), including spelled-out forms, full-width
 * characters and the Chinese ways (微信, QQ, 加我…, through noContact). Regex only.
 */
export function containsContact(text: string): boolean {
  const t = text.normalize("NFKC");
  if (EMAIL.test(t) || URL_LIKE.test(t) || HANDLE.test(t) || !noContact(t)) return true;
  return [...t.matchAll(PHONE)].some((m) => m[0].replace(/\D/g, "").length >= 8);
}

/** A reader reading the person may review: theirs, a real reader's, delivered and not refunded. */
async function reviewable(db: AnyDb, userId: string, readingId: string) {
  if (!UUID.test(readingId)) return null;
  const pr = schema.paidReading;
  const [r] = await db
    .select({ readerId: pr.readerId, deliveredAt: pr.deliveredAt })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "reader"), isNotNull(pr.reply), isNotNull(pr.deliveredAt), isNotNull(pr.readerId), sql`${pr.status} not in ('refunding', 'refunded')`));
  return r?.readerId && r.deliveredAt ? { readerId: r.readerId, until: new Date(r.deliveredAt.getTime() + REVIEW_DAYS * 86_400_000) } : null;
}

export type PostReview = "ok" | "missing" | "exists" | "late" | "contact" | "hidden";

export async function postReview(db: AnyDb, userId: string, readingId: string, input: { stars: number; comment?: string }, now: Date): Promise<PostReview> {
  const r = await reviewable(db, userId, readingId);
  if (!r) return "missing";
  if (now > r.until) return "late";
  const commentsOn = await getSetting(db, "review_comments_on");
  const comment = commentsOn ? (input.comment ?? "").trim() || null : null;
  if (comment && HIDDEN.test(comment)) return "hidden";
  if (comment && containsContact(comment)) return "contact";
  const saved = await db
    .insert(schema.readerReview)
    .values({ paidReadingId: readingId, readerId: r.readerId, userId, stars: input.stars, comment, createdAt: now })
    .onConflictDoNothing()
    .returning({ id: schema.readerReview.paidReadingId });
  return saved.length ? "ok" : "exists";
}

/** The person deletes their own review (there is no editing). */
export async function deleteReview(db: AnyDb, userId: string, readingId: string): Promise<void> {
  if (!UUID.test(readingId)) return;
  const rr = schema.readerReview;
  await db.delete(rr).where(and(eq(rr.paidReadingId, readingId), eq(rr.userId, userId)));
}

/** The review part of a reader reading's view, for its buyer. */
export interface ReviewView {
  open: boolean;
  until: string | null;
  commentsOn: boolean;
  mine: { stars: number; comment: string | null } | null;
}

export async function reviewView(db: AnyDb, userId: string, readingId: string, now: Date): Promise<ReviewView | null> {
  const r = await reviewable(db, userId, readingId);
  if (!r) return null;
  const rr = schema.readerReview;
  const [[mine], commentsOn] = await Promise.all([db.select({ stars: rr.stars, comment: rr.comment, status: rr.commentStatus }).from(rr).where(eq(rr.paidReadingId, readingId)), getSetting(db, "review_comments_on")]);
  return {
    open: !mine && now <= r.until,
    until: r.until.toISOString(),
    commentsOn,
    mine: mine ? { stars: mine.stars, comment: commentsOn && mine.status === "shown" ? mine.comment : null } : null
  };
}

const average = (sum: number, n: number) => Math.round((sum / n) * 10) / 10;

/** Average and count per reader, for Ask's reader cards: null under 3 reviews. */
export async function ratings(db: AnyDb, readerIds: string[]): Promise<Map<string, { average: number; count: number }>> {
  if (!readerIds.length) return new Map();
  const rr = schema.readerReview;
  const rows = await db
    .select({ readerId: rr.readerId, n: sql<number>`count(*)::int`, sum: sql<number>`sum(${rr.stars})::int` })
    .from(rr)
    .where(inArray(rr.readerId, readerIds))
    .groupBy(rr.readerId);
  return new Map(rows.filter((r) => r.n >= MIN_REVIEWS).map((r) => [r.readerId, { average: average(r.sum, r.n), count: r.n }]));
}

export interface ReaderReviews {
  average: number | null;
  count: number;
  /** Newest shown comments, with their stars and month (YYYY-MM). Empty under 3 reviews or with comments off. */
  items: { stars: number; comment: string | null; month: string }[];
}

/** A reader's reviews as anyone signed in sees them; null for someone who isn't an approved reader. */
export async function readerReviews(db: AnyDb, readerId: string): Promise<ReaderReviews | null> {
  const approved = rowsOf(await db.execute(sql`select 1 from reader_profile where user_id = ${readerId} and approved_at is not null`));
  if (!approved.length) return null;
  const rr = schema.readerReview;
  const [[totals], commentsOn] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${rr.stars}), 0)::int` }).from(rr).where(eq(rr.readerId, readerId)),
    getSetting(db, "review_comments_on")
  ]);
  const n = totals?.n ?? 0;
  if (n < MIN_REVIEWS) return { average: null, count: n, items: [] };
  const items = commentsOn
    ? await db
        .select({ stars: rr.stars, comment: rr.comment, createdAt: rr.createdAt })
        .from(rr)
        .where(and(eq(rr.readerId, readerId), eq(rr.commentStatus, "shown"), isNotNull(rr.comment)))
        .orderBy(desc(rr.createdAt))
        .limit(NEWEST)
    : [];
  return { average: average(totals!.sum, n), count: n, items: items.map((i) => ({ stars: i.stars, comment: i.comment, month: i.createdAt.toISOString().slice(0, 7) })) };
}

export interface DeskReviews {
  average: number | null;
  count: number;
  /** Newest first, from 3 reviews. `ref` is for reporting; never the reading or who wrote it. */
  items: { ref: string; stars: number; comment: string | null; month: string; reported: boolean }[];
}

/** A reader's own reviews on the Desk: shown from 3, like everywhere else, so none can be traced to its writer. */
export async function deskReviews(db: AnyDb, readerId: string): Promise<DeskReviews> {
  const rr = schema.readerReview;
  const [rows, commentsOn] = await Promise.all([
    db.select({ ref: rr.ref, stars: rr.stars, comment: rr.comment, status: rr.commentStatus, createdAt: rr.createdAt, reportedAt: rr.reportedAt }).from(rr).where(eq(rr.readerId, readerId)).orderBy(desc(rr.createdAt)).limit(200),
    getSetting(db, "review_comments_on")
  ]);
  const [totals] = await db.select({ n: sql<number>`count(*)::int`, sum: sql<number>`coalesce(sum(${rr.stars}), 0)::int` }).from(rr).where(eq(rr.readerId, readerId));
  const n = totals?.n ?? 0;
  if (n < MIN_REVIEWS) return { average: null, count: n, items: [] };
  return {
    average: average(totals!.sum, n),
    count: n,
    items: rows.map((r) => ({ ref: r.ref, stars: r.stars, comment: commentsOn && r.status === "shown" ? r.comment : null, month: r.createdAt.toISOString().slice(0, 7), reported: r.reportedAt !== null }))
  };
}

/** The reader reports one of their reviews, once, with a short reason. Reporting hides nothing; the portal decides. */
export async function reportReview(db: AnyDb, readerId: string, ref: string, note: string, now: Date): Promise<"ok" | "missing" | "already"> {
  if (!UUID.test(ref)) return "missing";
  const rr = schema.readerReview;
  const done = await db
    .update(rr)
    .set({ reportNote: note, reportedAt: now })
    .where(and(eq(rr.ref, ref), eq(rr.readerId, readerId), sql`${rr.reportedAt} is null`))
    .returning({ ref: rr.ref });
  if (done.length) return "ok";
  const [exists] = await db.select({ ref: rr.ref }).from(rr).where(and(eq(rr.ref, ref), eq(rr.readerId, readerId)));
  return exists ? "already" : "missing";
}
