import { rowsOf, sql, type Db } from "@astro/db";
import { can, HttpError, type AuditEntry, type Role } from "@astro/server";

/**
 * The Reviews page (Plan 5 Part 3, mockup B7): every review of a real reader, newest first, with any report. Owner,
 * admin and moderator remove or restore comments (stars always stay). Never who wrote a review: the portal's database
 * role can't read reader_review.user_id at all.
 */

type Staff = { id: string; role: Role; email: string };
export interface ReviewDeps {
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
}
export type ReviewFilter = "all" | "reported" | "removed";
export interface ReviewRow {
  id: string;
  readerName: string | null;
  stars: number;
  comment: string | null;
  commentStatus: "shown" | "removed";
  reportNote: string | null;
  reportedAt: string | null;
  createdAt: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const allow = (staff: Staff) => {
  if (!can(staff.role, "reviews.moderate")) throw new HttpError(403, "forbidden");
};

export async function listReviews(db: Db, staff: Staff, filter: ReviewFilter): Promise<ReviewRow[]> {
  allow(staff);
  const where = filter === "reported" ? sql`and r.reported_at is not null` : filter === "removed" ? sql`and r.comment_status = 'removed'` : sql``;
  const rows = rowsOf<{ id: string; reader_name: string | null; stars: number; comment: string | null; comment_status: "shown" | "removed"; report_note: string | null; reported_at: Date | null; created_at: Date }>(
    await db.execute(sql`select r.paid_reading_id as id, p.display_name as reader_name, r.stars, r.comment, r.comment_status, r.report_note, r.reported_at, r.created_at
      from reader_review r left join reader_profile p on p.user_id = r.reader_id
      where true ${where} order by r.created_at desc limit 200`)
  );
  return rows.map((r) => ({
    id: r.id,
    readerName: r.reader_name,
    stars: r.stars,
    comment: r.comment,
    commentStatus: r.comment_status,
    reportNote: r.report_note,
    reportedAt: r.reported_at ? new Date(r.reported_at).toISOString() : null,
    createdAt: new Date(r.created_at).toISOString()
  }));
}

/** Removes a review's comment from view, or restores it. The stars always stay. */
export async function setCommentShown(db: Db, deps: ReviewDeps, staff: Staff, id: string, shown: boolean, now: Date): Promise<void> {
  allow(staff);
  if (!UUID.test(id)) throw new HttpError(404, "not_found");
  const done = rowsOf<{ stars: number; reader_id: string }>(
    await db.execute(sql`update reader_review r set comment_status = ${shown ? "shown" : "removed"}, removed_by = ${shown ? null : staff.id}, removed_at = ${shown ? null : now.toISOString()}::timestamptz
      where r.paid_reading_id = ${id}
      returning r.stars, r.reader_id`)
  );
  if (!done.length) throw new HttpError(404, "not_found");
  await deps.audit({ action: shown ? "review.restore_comment" : "review.remove_comment", entity: "reader_review", entityId: id, summary: { readerId: done[0]!.reader_id, stars: done[0]!.stars } });
}
