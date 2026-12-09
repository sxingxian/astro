import { rowsOf, sql, type Db } from "@astro/db";
import { can, HttpError, type Action, type AuditEntry, type Role } from "@astro/server";

type Staff = { id: string; role: Role; email: string };
export interface ReaderAdminDeps {
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
}
const allow = (staff: Staff, action: Action) => {
  if (!can(staff.role, action)) throw new HttpError(403, "forbidden");
};

export interface ReaderRow {
  userId: string;
  email: string;
  displayName: string | null;
  bio: string;
  focus: string[];
  approved: boolean;
  pending: { displayName: string | null; bio: string | null; focus: string[] | null } | null;
  takingRequests: boolean;
  /** "I read oracle cards" (guidance card): read only here; only the reader changes it. */
  readsOracle: boolean;
  /** "Reads Zi Wei Dou Shu": asked for by the reader, approved (or not yet) by the owner or an admin. */
  ziwei: "no" | "waiting" | "approved";
  checkLocked: boolean;
  /** Requests they hold now (claimed, drawing, being checked, or a follow-up). */
  holding: number;
  delivered: number;
}

/** Everyone with the reader role and their profile. Never a question or a reply: only counts. */
export async function listReaders(db: Db, staff: Staff): Promise<ReaderRow[]> {
  allow(staff, "readers.view");
  const rows = rowsOf<{
    user_id: string;
    email: string;
    display_name: string | null;
    bio: string | null;
    focus: string[] | null;
    approved_at: string | null;
    pending_display_name: string | null;
    pending_bio: string | null;
    pending_focus: string[] | null;
    taking_requests: boolean | null;
    reads_oracle: boolean | null;
    reads_ziwei: boolean | null;
    ziwei_approved_at: string | null;
    check_locked: boolean | null;
    holding: number;
    delivered: number;
  }>(
    await db.execute(sql`
      select rr.user_id, u.email, p.display_name, p.bio, p.focus, p.approved_at, p.pending_display_name, p.pending_bio, p.pending_focus, p.taking_requests, p.reads_oracle, p.reads_ziwei, p.ziwei_approved_at, p.check_locked,
        (select count(*)::int from paid_reading r where r.reader_id = rr.user_id and r.status in ('claimed', 'reader_picking', 'checking', 'follow_up')) as holding,
        (select count(*)::int from paid_reading r where r.reader_id = rr.user_id and r.status in ('ready', 'follow_up', 'answered')) as delivered
      from reader_role rr join "user" u on u.id = rr.user_id left join reader_profile p on p.user_id = rr.user_id
      where rr.revoked_at is null
      order by (p.pending_display_name is not null or p.pending_bio is not null or p.pending_focus is not null) desc, coalesce(p.display_name, u.email)
      limit 200`)
  );
  return rows.map((r) => ({
    userId: r.user_id,
    email: r.email,
    displayName: r.display_name,
    bio: r.bio ?? "",
    focus: r.focus ?? [],
    approved: r.approved_at !== null,
    pending: r.pending_display_name !== null || r.pending_bio !== null || r.pending_focus !== null ? { displayName: r.pending_display_name, bio: r.pending_bio, focus: r.pending_focus } : null,
    takingRequests: Boolean(r.taking_requests),
    readsOracle: Boolean(r.reads_oracle),
    ziwei: r.ziwei_approved_at ? "approved" : r.reads_ziwei ? "waiting" : "no",
    checkLocked: r.check_locked !== false,
    holding: Number(r.holding),
    delivered: Number(r.delivered)
  }));
}

/**
 * The owner approves a reader's profile change (it becomes what people see) or sends it back (what people see
 * stays). One compare-and-set on a change that's actually waiting.
 */
export async function approveProfile(db: Db, deps: ReaderAdminDeps, staff: Staff, readerId: string, decision: "approve" | "send_back"): Promise<void> {
  allow(staff, "readers.approve");
  const waiting = sql`(pending_display_name is not null or pending_bio is not null or pending_focus is not null)`;
  const done = rowsOf(
    await db.execute(
      decision === "approve"
        ? sql`update reader_profile set display_name = coalesce(pending_display_name, display_name), bio = coalesce(pending_bio, bio), focus = coalesce(pending_focus, focus),
            pending_display_name = null, pending_bio = null, pending_focus = null, approved_at = now(), approved_by = ${staff.id}, updated_at = now()
            where user_id = ${readerId} and ${waiting} and coalesce(pending_display_name, display_name) is not null returning user_id`
        : sql`update reader_profile set pending_display_name = null, pending_bio = null, pending_focus = null, updated_at = now() where user_id = ${readerId} and ${waiting} returning user_id`
    )
  );
  if (!done.length) throw new HttpError(409, "nothing_pending");
  await deps.audit({ action: "reader.approve", entity: "user", entityId: readerId, summary: { readerId, decision } });
}

/**
 * Zi Wei Dou Shu (spec §10): the owner or an admin approves a reader's "Reads Zi Wei", or removes the approval (the
 * reader's request stays, shown as waiting). Requests the reader already holds stay with them. Audit-logged.
 */
export async function setZiweiApproval(db: Db, deps: ReaderAdminDeps, staff: Staff, readerId: string, approve: boolean): Promise<void> {
  allow(staff, "readers.ziwei");
  const done = rowsOf(
    await db.execute(
      approve
        ? sql`update reader_profile set ziwei_approved_at = now(), ziwei_approved_by = ${staff.id}, updated_at = now() where user_id = ${readerId} and reads_ziwei and ziwei_approved_at is null returning user_id`
        : sql`update reader_profile set ziwei_approved_at = null, ziwei_approved_by = null, updated_at = now() where user_id = ${readerId} and ziwei_approved_at is not null returning user_id`
    )
  );
  if (!done.length) throw new HttpError(409, "nothing_pending");
  await deps.audit({ action: approve ? "reader.ziwei_approve" : "reader.ziwei_remove", entity: "user", entityId: readerId, summary: { readerId } });
}

/** The owner locks a reader to "always check with AI", or lets them choose. */
export async function setLock(db: Db, deps: ReaderAdminDeps, staff: Staff, readerId: string, locked: boolean): Promise<void> {
  allow(staff, "readers.approve");
  const done = rowsOf(await db.execute(sql`update reader_profile set check_locked = ${locked}, updated_at = now() where user_id = ${readerId} returning user_id`));
  if (!done.length) throw new HttpError(404, "not_found");
  await deps.audit({ action: "reader.lock", entity: "user", entityId: readerId, summary: { readerId, locked } });
}
