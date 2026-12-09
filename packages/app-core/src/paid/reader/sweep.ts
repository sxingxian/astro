import { emailWording } from "../../copy";
import { rowsOf, sql, type AnyDb } from "@astro/db";
import { followUpDelayedEmail, getSettings, ownerFollowUpMissedEmail, ownerNoReaderEmail, readerHoldEndingEmail, readerQueueDigestEmail, type Mail } from "@astro/server";
import type { SendMany } from "../types";

const H = 3_600_000;
/** A reply waiting this long in `checking` with no progress has lost its queue message: it goes back to the reader. */
const CHECK_LOST_MS = 35 * 60_000;

export interface ReaderSweepDeps {
  db: AnyDb;
  sendMany: SendMany;
  mail: (m: Mail) => Promise<void>;
  appUrl: string;
}

export interface ReaderSweepResult {
  offersExpired: number;
  requeued: number;
  noReader: number;
  followUpsRequeued: number;
  followUpsMissed: number;
  warned: number;
  digests: number;
  checksReturned: number;
  /** Zi Wei requests whose birth details were wiped because they closed (Part D2). */
  birthsWiped: number;
  used: number;
}

/** A short reference for owner emails: never the question or the person. */
const ref = (id: string) => `R-${id.slice(0, 8).toUpperCase()}`;

/**
 * Reader timing, in the 5-minute sweep (spec §5.6), within the run's budget. Every rule is one bulk compare-and-set
 * update on readings that are due, oldest first, so a run stays small and a rule never acts twice.
 */
export async function readerSweep(deps: ReaderSweepDeps, now: Date, budget: number): Promise<ReaderSweepResult> {
  const { db } = deps;
  const out: ReaderSweepResult = { offersExpired: 0, requeued: 0, noReader: 0, followUpsRequeued: 0, followUpsMissed: 0, warned: 0, digests: 0, checksReturned: 0, birthsWiped: 0, used: 0 };
  let left = budget;
  const at = now.toISOString();
  const take = <T>(rows: T[]) => ((left -= rows.length), (out.used += rows.length), rows);
  const run = async <T>(q: ReturnType<typeof sql>) => (left > 0 ? take(rowsOf<T>(await db.execute(q))) : []);
  const s = await getSettings(db, ["reader_deadline_hours", "ziwei_reader_deadline_hours"] as const);
  const followUpHold = (hours: number) => new Date(now.getTime() + hours * H).toISOString();
  const owner = async () => rowsOf<{ email: string; locale: string }>(await db.execute(sql`select u.email, u.locale from "user" u join staff_role s on s.user_id = u.id where s.role = 'owner' and s.revoked_at is null limit 1`))[0] ?? null;
  const words = (locale: string) => emailWording(db, locale);
  const send = (m: Mail) => deps.mail(m).catch(() => console.error("astro-api: sweep email not sent", m.subject));

  // 1. An offer nobody accepted in time goes to the open queue.
  out.offersExpired = (
    await run(sql`update paid_reading set status = 'queued', offer_until = null, progress_at = ${at}::timestamptz
      where id in (select id from paid_reading where kind = 'reader' and status = 'offered' and offer_until < ${at}::timestamptz and deadline_at > ${at}::timestamptz order by offer_until limit ${left})
        and status = 'offered' returning id`)
  ).length;

  // 2. A hold that ran out: the first miss goes back to the queue (if there's still time); a second miss refunds.
  out.requeued = (
    await run(sql`update paid_reading set status = 'queued', reader_id = null, hold_until = null, hold_warned_at = null, reply_draft = null, check_notes = null, misses = misses + 1, progress_at = ${at}::timestamptz
      where id in (select id from paid_reading where kind = 'reader' and status in ('claimed', 'reader_picking') and hold_until < ${at}::timestamptz and misses = 0 and deadline_at > ${at}::timestamptz order by hold_until limit ${left})
        and status in ('claimed', 'reader_picking') and hold_until < ${at}::timestamptz returning id`)
  ).length;

  // 2b and 3. A second missed hold, or a request still waiting at its deadline: refunded in full.
  const refunds = await run<{ id: string }>(sql`update paid_reading set status = 'refunding', refund_reason = 'no_reader', step = null, progress_at = ${at}::timestamptz
    where id in (select id from paid_reading where kind = 'reader' and (
        (status in ('claimed', 'reader_picking') and hold_until < ${at}::timestamptz and (misses > 0 or deadline_at <= ${at}::timestamptz))
        or (status in ('queued', 'offered') and deadline_at < ${at}::timestamptz)
      ) order by coalesce(hold_until, deadline_at) limit ${left})
      and status in ('claimed', 'reader_picking', 'queued', 'offered') returning id`);
  out.noReader = refunds.length;
  if (refunds.length) {
    await deps.sendMany(refunds.map((r) => ({ readingId: r.id, step: "refund" as const, tries: 0 })));
    const to = await owner();
    if (to) for (const r of refunds) await send(ownerNoReaderEmail(to.email, ref(r.id), await words(to.locale)));
  }

  // 4. A follow-up its reader missed: open to any reader until the deadline; missed again, the person gets an
  // apology and the owner is alerted to assign a reader (it stays open: hold_until null marks "alerted").
  out.followUpsRequeued = (
    await run(sql`update paid_reading set reader_id = null,
        hold_until = case when service = 'ziwei' then ${followUpHold(s.ziwei_reader_deadline_hours)}::timestamptz else ${followUpHold(s.reader_deadline_hours)}::timestamptz end, hold_warned_at = null, misses = misses + 1, progress_at = ${at}::timestamptz
      where id in (select id from paid_reading where kind = 'reader' and status = 'follow_up' and hold_until < ${at}::timestamptz and misses = 0 order by hold_until limit ${left})
        and status = 'follow_up' and misses = 0 returning id`)
  ).length;
  const missed = await run<{ id: string; email: string; locale: string }>(sql`update paid_reading r set reader_id = null, hold_until = null, hold_warned_at = null, misses = r.misses + 1, progress_at = ${at}::timestamptz
    from "user" u
    where r.id in (select id from paid_reading where kind = 'reader' and status = 'follow_up' and hold_until < ${at}::timestamptz and misses > 0 order by hold_until limit ${left})
      and r.status = 'follow_up' and r.hold_until < ${at}::timestamptz and u.id = r.user_id returning r.id, u.email, u.locale`);
  out.followUpsMissed = missed.length;
  if (missed.length) {
    const to = await owner();
    for (const m of missed) {
      await send(followUpDelayedEmail(m.email, await words(m.locale)));
      if (to) await send(ownerFollowUpMissedEmail(to.email, ref(m.id), await words(to.locale)));
    }
  }

  // A reply whose screening message was lost: back to the reader, who may send it unchecked unless locked.
  out.checksReturned = (
    await run(sql`update paid_reading set status = case when reply is not null and follow_up_question is not null then 'follow_up' else 'claimed' end,
        step = null, tries = 0, check_notes = '{"kind":"no_service"}'::jsonb, progress_at = ${at}::timestamptz
      where id in (select id from paid_reading where kind = 'reader' and status = 'checking' and progress_at < ${new Date(now.getTime() - CHECK_LOST_MS).toISOString()}::timestamptz order by progress_at limit ${left})
        and status = 'checking' returning id`)
  ).length;

  // 5. Holds ending within 2 hours: one reminder each (a new hold clears hold_warned_at).
  const warned = await run<{ email: string; locale: string }>(sql`update paid_reading r set hold_warned_at = ${at}::timestamptz
    from "user" u
    where r.id in (select id from paid_reading where kind = 'reader' and status in ('claimed', 'reader_picking', 'follow_up') and reader_id is not null and hold_warned_at is null
        and hold_until > ${at}::timestamptz and hold_until <= ${new Date(now.getTime() + 2 * H).toISOString()}::timestamptz order by hold_until limit ${left})
      and r.hold_warned_at is null and u.id = r.reader_id returning u.email, u.locale`);
  out.warned = warned.length;
  for (const w of warned) await send(readerHoldEndingEmail(w.email, `${deps.appUrl}/desk`, await words(w.locale)));

  // 6. Queue digest: each reader taking requests hears about new open requests at most once an hour.
  const digests = await run<{ email: string; locale: string; n: number }>(sql`
    with due as (
      select p.user_id, count(r.id)::int as n
      from reader_profile p
      join paid_reading r on r.kind = 'reader' and r.reader_id is null and r.user_id <> p.user_id
        and (r.status = 'queued' or (r.status = 'follow_up' and r.hold_until is not null))
        and r.progress_at > coalesce(p.digest_at, '-infinity'::timestamptz)
        and (r.service <> 'ziwei' or (p.reads_ziwei and p.ziwei_approved_at is not null))
      where p.taking_requests and p.approved_at is not null and p.display_name is not null
        and (p.digest_at is null or p.digest_at < ${new Date(now.getTime() - H).toISOString()}::timestamptz)
        and exists (select 1 from reader_role rr where rr.user_id = p.user_id and rr.revoked_at is null)
      group by p.user_id
      limit ${left}
    )
    update reader_profile p set digest_at = ${at}::timestamptz
    from due, "user" u
    where p.user_id = due.user_id and u.id = p.user_id and u.disabled_at is null
    returning u.email, u.locale, due.n`);
  out.digests = digests.length;
  for (const d of digests) await send(readerQueueDigestEmail(d.email, Number(d.n), `${deps.appUrl}/desk`, await words(d.locale)));

  // 7. A Zi Wei request that has closed (follow-up window over, follow-up answered, refunded, or a checkout left unpaid for a day) loses its
  // birth details (owner decision 9 Dec: they leave the Desk when the request closes). The chart stays: it's the record.
  out.birthsWiped = (
    await run(sql`update paid_reading set ziwei_birth = null
      where id in (select id from paid_reading where ziwei_birth is not null and (
          status in ('answered', 'refunding', 'refunded')
          or (status = 'expired' and created_at < ${new Date(now.getTime() - 24 * H).toISOString()}::timestamptz)
          or (status = 'ready' and (follow_up_until is null or follow_up_until < ${at}::timestamptz))
        ) limit ${left})
      returning id`)
  ).length;
  return out;
}
