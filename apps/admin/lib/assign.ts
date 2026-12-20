import { rowsOf, sql, type Db } from "@astro/db";
import { can, emailSpread, getSettings, HttpError, readerAssignedEmail, readerReassignedEmail, type AuditEntry, type EmailT, type Mail, type Role } from "@astro/server";

export interface AssignDeps {
  sendMail: (m: Mail) => Promise<void>;
  audit: (e: Omit<AuditEntry, "actorId" | "actorRole" | "ip">) => Promise<void>;
  /** The app's address, for the link to the reader's desk. */
  appUrl: string;
  emailT?: EmailT;
}

type Staff = { id: string; role: Role; email: string };
const H = 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Staff give a reader reading to a reader (or move it to another). The reader must be active: reader role, account
 * on, current guidelines accepted, profile approved. The hold starts again but never runs past the deadline. Only a
 * reading still waiting for or held by a reader, or a follow-up waiting for its answer, can be assigned; a reply
 * being checked or delivered can't.
 */
export async function assignReading(db: Db, deps: AssignDeps, staff: Staff, readingId: string, readerId: string, now: Date): Promise<void> {
  if (!can(staff.role, "orders.assign")) throw new HttpError(403, "forbidden");
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const [reader] = rowsOf<{ email: string }>(
    await db.execute(sql`
      select u.email from "user" u
      join reader_profile p on p.user_id = u.id and p.approved_at is not null
      where u.id = ${readerId} and u.disabled_at is null
        and exists (select 1 from reader_role rr where rr.user_id = u.id and rr.revoked_at is null)
        and exists (select 1 from guideline_acceptance a where a.user_id = u.id
          and a.version = (select coalesce(max(id), 0) from text_version where kind = 'guidelines'))`)
  );
  if (!reader) throw new HttpError(422, "not_a_reader");
  const [before] = rowsOf<{ reader_id: string | null; user_id: string }>(await db.execute(sql`select reader_id, user_id from paid_reading where id = ${readingId}::uuid and kind = 'reader'`));
  if (!before) throw new HttpError(404, "not_found");
  if (before.user_id === readerId) throw new HttpError(422, "not_a_reader");
  // A reading with a guidance card, or an Oracle reading, only goes to a reader who reads oracle cards (spec 2026-12-09 §6.4, 2026-12-20 §7).
  const [fit] = rowsOf<{ ok: boolean; ziwei: boolean }>(
    await db.execute(sql`select (not exists (select 1 from guidance_card g where g.paid_reading_id = ${readingId}::uuid)
        and not exists (select 1 from paid_reading o where o.id = ${readingId}::uuid and o.service = 'oracle'))
      or coalesce((select reads_oracle from reader_profile where user_id = ${readerId}), false) as ok,
      (select service = 'ziwei' from paid_reading where id = ${readingId}::uuid)
        and not coalesce((select reads_ziwei and ziwei_approved_at is not null from reader_profile where user_id = ${readerId}), false) as ziwei`)
  );
  if (!fit?.ok) throw new HttpError(422, "tarot_only");
  // A Zi Wei reading only goes to a reader approved for Zi Wei (spec §10).
  if (fit.ziwei) throw new HttpError(422, "not_ziwei");

  const { reader_hold_hours: hours } = await getSettings(db, ["reader_hold_hours"] as const);
  const hold = new Date(now.getTime() + hours * H).toISOString();
  const [moved] = rowsOf<{ spread: "one" | "three" | null; service: "tarot" | "ziwei" | "oracle"; first_name: string }>(
    await db.execute(sql`
      update paid_reading r set
        status = case when r.status = 'follow_up' then 'follow_up'
          when r.picked_by = 'reader' and not exists (select 1 from draw_session ds where ds.id = r.draw_session_id and ds.status = 'complete') then 'reader_picking'
          else 'claimed' end,
        reader_id = ${readerId}, offer_until = null, hold_warned_at = null,
        hold_until = case when r.status = 'follow_up' then ${hold}::timestamptz else least(${hold}::timestamptz, coalesce(r.deadline_at, ${hold}::timestamptz)) end,
        progress_at = ${now.toISOString()}::timestamptz
      from "user" u
      where r.id = ${readingId}::uuid and u.id = r.user_id and r.kind = 'reader'
        and r.status in ('offered', 'queued', 'claimed', 'reader_picking', 'follow_up')
        and r.reader_id is not distinct from ${before.reader_id}
      returning r.spread, r.service, case when r.service = 'ziwei' then '' else split_part(trim(u.name), ' ', 1) end as first_name`)
  );
  if (!moved) throw new HttpError(409, "not_assignable");

  await deps.audit({ action: "order.assign", entity: "paid_reading", entityId: readingId, summary: { readingId, readerId } });
  const send = (m: Mail) => deps.sendMail(m).catch(() => console.error("astro-admin: assign email not sent", readingId));
  // A Zi Wei request carries its number, never the person's name.
  const ziwei = moved.service === "ziwei";
  await send(readerAssignedEmail(reader.email, ziwei ? `ZW-${readingId.replace(/-/g, "").slice(0, 4).toUpperCase()}` : moved.first_name || "Someone", emailSpread(moved.service, moved.spread), `${deps.appUrl}/desk`, deps.emailT));
  if (before.reader_id && before.reader_id !== readerId) {
    const [prev] = rowsOf<{ email: string }>(await db.execute(sql`select email from "user" where id = ${before.reader_id}`));
    if (prev) await send(readerReassignedEmail(prev.email, deps.emailT));
  }
}
