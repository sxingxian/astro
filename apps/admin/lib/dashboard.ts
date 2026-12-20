import { sql, type Db } from "@astro/db";

export type DashboardRange = "today" | "7d";

export interface DashboardCounts {
  readings: number;
  readingsOne: number;
  readingsThree: number;
  /** Three ways to read (spec 2026-12-20 §10): Tarot + Oracle readings (with a guidance card) and Oracle readings. No person recorded. */
  readingsWithOracle: number;
  readingsOracle: number;
  signUps: number;
  signUpsTwoStep: number;
  /** Signed-in people who started a reading in the range. */
  activePeople: number;
  /** Check-ins with an answer (skipped ones don't count). Notes are never read. */
  checkInsAnswered: number;
  /** Plan 5: signed-in people with a reading in the range and another on an earlier day within the 7 days before it. */
  comingBack: number;
  guestDraws: number;
  ownLogs: number;
  /** Plan 5 day totals (no person recorded): share images made, data downloads, readings deleted. */
  shareImages: number;
  /** Paid readings past payment and not refunded, by when they were paid. */
  paidBought: number;
  paidAi: number;
  paidReader: number;
  /** Paid in the range but refunded (or being refunded): money given back, so not counted as bought. */
  paidRefunded: number;
  downloads: number;
  deleted: number;
}

/** Today is the current UTC day; 7 days is the last 7 UTC days including today. One aggregate query. */
export async function getDashboard(db: Db, range: DashboardRange, now = new Date()): Promise<DashboardCounts> {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const since = new Date(today.getTime() - (range === "7d" ? 6 : 0) * 86_400_000).toISOString();
  const [r] = await db.execute<Record<keyof DashboardCounts, number>>(sql`
    select
      (select count(*)::int from draw_session where status = 'complete' and completed_at >= ${since}::timestamptz) as "readings",
      (select count(*)::int from draw_session where status = 'complete' and spread = 'one' and completed_at >= ${since}::timestamptz) as "readingsOne",
      (select count(*)::int from draw_session where status = 'complete' and spread = 'three' and completed_at >= ${since}::timestamptz) as "readingsThree",
      (select count(*)::int from draw_session s where s.status = 'complete' and s.spread not like 'oracle%' and s.completed_at >= ${since}::timestamptz
        and exists (select 1 from guidance_card g left join paid_reading p on p.id = g.paid_reading_id where g.session_id = s.id or p.draw_session_id = s.id)) as "readingsWithOracle",
      (select count(*)::int from draw_session where status = 'complete' and spread like 'oracle%' and completed_at >= ${since}::timestamptz) as "readingsOracle",
      (select count(*)::int from "user" where created_at >= ${since}::timestamptz) as "signUps",
      (select count(*)::int from "user" where created_at >= ${since}::timestamptz and two_factor_enabled) as "signUpsTwoStep",
      (select count(distinct user_id)::int from draw_session where user_id is not null and created_at >= ${since}::timestamptz) as "activePeople",
      (select count(*)::int from check_in where outcome <> 'skipped' and created_at >= ${since}::timestamptz) as "checkInsAnswered",
      (select count(distinct a.user_id)::int from draw_session a
        where a.user_id is not null and a.status = 'complete' and a.completed_at >= ${since}::timestamptz
          and exists (select 1 from draw_session b where b.user_id = a.user_id and b.status in ('complete', 'deleted')
            and b.local_day < a.local_day and b.local_day >= a.local_day - 7)) as "comingBack",
      (select count(*)::int from draw_session where user_id is null and status = 'complete' and completed_at >= ${since}::timestamptz) as "guestDraws",
      (select count(*)::int from draw_session where kind = 'own' and status = 'complete' and completed_at >= ${since}::timestamptz) as "ownLogs",
      (select count(*)::int from paid_reading where paid_at >= ${since}::timestamptz and status not in ('awaiting_payment', 'expired', 'refunding', 'refunded')) as "paidBought",
      (select count(*)::int from paid_reading where paid_at >= ${since}::timestamptz and status not in ('awaiting_payment', 'expired', 'refunding', 'refunded') and kind = 'ai') as "paidAi",
      (select count(*)::int from paid_reading where paid_at >= ${since}::timestamptz and status not in ('awaiting_payment', 'expired', 'refunding', 'refunded') and kind = 'reader') as "paidReader",
      (select count(*)::int from paid_reading where paid_at >= ${since}::timestamptz and status in ('refunding', 'refunded')) as "paidRefunded",
      (select coalesce(sum(n), 0)::int from daily_count where name = 'share_image' and day >= ${since}::date) as "shareImages",
      (select coalesce(sum(n), 0)::int from daily_count where name = 'data_download' and day >= ${since}::date) as "downloads",
      (select coalesce(sum(n), 0)::int from daily_count where name = 'reading_deleted' and day >= ${since}::date) as "deleted"`);
  return r as DashboardCounts;
}
