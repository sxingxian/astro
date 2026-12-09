import { rowsOf, schema, sql, type AnyDb } from "@astro/db";

/** A day total that Astro keeps without recording anyone (Plan 5 Part 2). */
export type CountName = (typeof schema.COUNT_NAMES)[number];

const utcDay = (now: Date) => now.toISOString().slice(0, 10);

/** Adds one to today's (UTC) total for `name`. */
export async function addCount(db: AnyDb, name: CountName, now: Date): Promise<void> {
  await db.execute(sql`insert into daily_count (day, name, n) values (${utcDay(now)}::date, ${name}, 1)
    on conflict (day, name) do update set n = daily_count.n + 1`);
}

/**
 * Deletes one of the person's finished free readings: its cards, note and check-in go, and the reading becomes an
 * empty marker (`status = 'deleted'`) so the once-a-day index keeps that day's free draw used (a seasonal spread's
 * season stays used the same way). One statement, so it can't half-happen. Anything else (someone else's, own-deck or
 * paid draws, an unfinished reading, a seasonal spread with an AI reading) is "missing".
 */
export async function deleteReading(db: AnyDb, userId: string, id: string, now: Date): Promise<"deleted" | "missing"> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return "missing";
  const rows = rowsOf<{ id: string }>(
    await db.execute(sql`
      with target as (
        update draw_session set status = 'deleted', deleted_at = ${now.toISOString()}::timestamptz
        where id = ${id}::uuid and user_id = ${userId} and status = 'complete'
          and (kind = 'daily' or (kind = 'season' and not exists (
            select 1 from paid_reading p where p.draw_session_id = draw_session.id and p.status not in ('expired', 'refunded'))))
        returning id
      ),
      decks as (delete from draw_deck where session_id in (select id from target)),
      note as (delete from reading_note where session_id in (select id from target)),
      guidance as (delete from guidance_card where session_id in (select id from target)),
      checkin as (delete from check_in where session_id in (select id from target)),
      counted as (
        insert into daily_count (day, name, n) select ${utcDay(now)}::date, 'reading_deleted', 1 from target
        on conflict (day, name) do update set n = daily_count.n + 1
      )
      select id from target`)
  );
  return rows.length ? "deleted" : "missing";
}
