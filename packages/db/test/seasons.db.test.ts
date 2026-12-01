import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

// Plan 5 Part 4b: seasonal spreads (migration 0018).

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-s', 'S', 's@example.com', true)`;
});
afterAll(async () => {
  await sql.end();
});

const draw = (season: string | null, kind = "season", spread = "season", user: string | null = "u-s", guest: string | null = null) =>
  sql`insert into draw_session (user_id, guest_hash, spread, local_day, time_zone, kind, season) values (${user}, ${guest}, ${spread}, '2027-02-06', 'UTC', ${kind}, ${season})`;

describe("seasonal draws", () => {
  it("allows one draw per season per account", async () => {
    await draw("lny-2027");
    await expect(draw("lny-2027")).rejects.toThrow(/draw_session_season_uq/);
    await draw("lny-2028");
  });

  it("keeps the season, kind and spread together, for accounts only", async () => {
    await expect(draw(null)).rejects.toThrow(/draw_session_season_check/);
    await expect(draw("lny-2029", "daily", "one")).rejects.toThrow(/draw_session_season_check/);
    await expect(draw("lny-2029", "season", "three")).rejects.toThrow(/draw_session_season_check/);
    await expect(draw("easter-2027")).rejects.toThrow(/draw_session_season_check/);
    await expect(draw("lny-2030", "season", "season", null, "g")).rejects.toThrow(/draw_session_season_check/);
    await draw(null, "daily", "one");
  });

  it("stores a birthday as month and day", async () => {
    await sql`update "user" set birthday = '02-29', birthday_set_at = now() where id = 'u-s'`;
    await expect(sql`update "user" set birthday = '13-01' where id = 'u-s'`).rejects.toThrow(/user_birthday_check/);
    await expect(sql`update "user" set birthday = '1990-02-01' where id = 'u-s'`).rejects.toThrow(/user_birthday_check/);
  });
});
