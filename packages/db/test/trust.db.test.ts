import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

// Plan 5 Part 2: deleted readings and day totals (migration 0015).

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-t', 'Trust', 't@example.com', true)`;
});
afterAll(async () => {
  await sql.end();
});

describe("trust data", () => {
  it("accepts a deleted reading with when it was deleted", async () => {
    const [r] = await sql<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, deleted_at)
      values ('u-t', 'one', '2026-11-30', 'Asia/Singapore', 'deleted', now()) returning id`;
    expect(r!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("keeps day totals with no person in them", async () => {
    const cols = await sql<{ column_name: string }[]>`select column_name from information_schema.columns where table_name = 'daily_count' order by ordinal_position`;
    expect(cols.map((c) => c.column_name)).toEqual(["day", "name", "n"]);
    const [pk] = await sql<{ cols: string }[]>`select string_agg(a.attname, ',' order by a.attnum) as cols from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = 'daily_count'::regclass and i.indisprimary`;
    expect(pk!.cols).toBe("day,name");
    await expect(sql`insert into daily_count (day, name, n) values ('2026-11-30', 'page_view', 1)`).rejects.toThrow(/daily_count_name_check/);
  });

  it("lets the portal read day totals and the kind and day of readings, nothing more", async () => {
    const [g] = await sql<{ counts: boolean; kind: boolean; day: boolean; guest: boolean }[]>`select
      has_table_privilege('astro_admin', 'daily_count', 'select') as counts,
      has_column_privilege('astro_admin', 'draw_session', 'kind', 'select') as kind,
      has_column_privilege('astro_admin', 'draw_session', 'local_day', 'select') as day,
      has_column_privilege('astro_admin', 'draw_session', 'guest_hash', 'select') as guest`;
    expect(g).toEqual({ counts: true, kind: true, day: true, guest: false });
  });
});
