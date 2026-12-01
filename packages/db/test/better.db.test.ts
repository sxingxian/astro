import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

// Plan 5 Part 3: challenges and reader reviews (migration 0016).

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });
let ai = "";
let rr = "";

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-b', 'B', 'b@example.com', true), ('r-b', 'R', 'r@example.com', true)`;
  ai = (await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day)
    values ('u-b', 'ai', 'one', 'q', 'sgd', 700, 'ready', 'UTC', '2026-12-01') returning id`)[0]!.id;
  rr = (await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, reader_id)
    values ('u-b', 'reader', 'one', 'q', 'sgd', 2000, 'ready', 'UTC', '2026-12-01', 'r-b') returning id`)[0]!.id;
});
afterAll(async () => {
  await sql.end();
});

describe("challenges", () => {
  it("allows one challenge per reading, in the known statuses", async () => {
    await sql`insert into reading_challenge (paid_reading_id, status) values (${ai}, 'writing')`;
    await expect(sql`insert into reading_challenge (paid_reading_id, status) values (${ai}, 'writing')`).rejects.toThrow(/reading_challenge_pkey/);
    await expect(sql`update reading_challenge set status = 'maybe' where paid_reading_id = ${ai}`).rejects.toThrow(/reading_challenge_status_check/);
    for (const s of ["awaiting_payment", "writing", "ready", "failed", "refunding", "refunded", "expired"]) await sql`update reading_challenge set status = ${s} where paid_reading_id = ${ai}`;
  });

  it("accepts challenge prices", async () => {
    await sql`insert into price (product, spread, currency, mode, amount_minor) values ('challenge', 'one', 'sgd', 'test', 200)`;
  });
});

describe("reviews", () => {
  it("keeps one review per reading with 1 to 5 stars and a short comment", async () => {
    await expect(sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars) values (${rr}, 'r-b', 'u-b', 6)`).rejects.toThrow(/reader_review_stars_check/);
    await expect(sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment) values (${rr}, 'r-b', 'u-b', 5, ${"x".repeat(281)})`).rejects.toThrow(/reader_review_comment_check/);
    await sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment) values (${rr}, 'r-b', 'u-b', 5, 'Kind.')`;
    await expect(sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars) values (${rr}, 'r-b', 'u-b', 4)`).rejects.toThrow(/reader_review_pkey/);
    const [r] = await sql<{ comment_status: string }[]>`select comment_status from reader_review where paid_reading_id = ${rr}`;
    expect(r!.comment_status).toBe("shown");
  });

  it("lets the portal moderate comments without seeing who wrote them", async () => {
    const [g] = await sql<Record<string, boolean>[]>`select
      has_column_privilege('astro_admin', 'reader_review', 'stars', 'select') as stars,
      has_column_privilege('astro_admin', 'reader_review', 'comment', 'select') as comment,
      has_column_privilege('astro_admin', 'reader_review', 'user_id', 'select') as who,
      has_column_privilege('astro_admin', 'reader_review', 'comment_status', 'update') as moderate,
      has_column_privilege('astro_admin', 'reader_review', 'comment', 'update') as rewrite,
      has_column_privilege('astro_admin', 'reading_challenge', 'status', 'select') as challenge`;
    expect(g).toEqual({ stars: true, comment: true, who: false, moderate: true, rewrite: false, challenge: true });
  });

  it("goes when the reviewer's account goes", async () => {
    await sql`delete from "user" where id = 'u-b'`;
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from reader_review`;
    expect(n!.n).toBe(0);
  });
});
