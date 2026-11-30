import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-o', 'Owner of a deck', 'o@example.com', true)`;
});
afterAll(async () => {
  await sql.end();
});

const draw = (kind: string, question: string | null, source = "own_deck") =>
  sql<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, source, question, completed_at)
    values ('u-o', 'one', '2026-11-30', 'Asia/Singapore', 'complete', ${kind}, ${source}, ${question}, now()) returning id`;
const paid = (sessionId: string, status: string) =>
  sql`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
    values ('u-o', 'ai', 'one', 'What now?', 'sgd', 700, ${status}, 'Asia/Singapore', '2026-11-30', ${sessionId})`;

describe("own-deck draws", () => {
  it("stores an own-deck draw with its question", async () => {
    const [row] = await draw("own", "What now?");
    expect(row!.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses a question on any other kind of draw, and one over 280 characters", async () => {
    await expect(draw("daily", "Why?", "sealed")).rejects.toThrow(/draw_session_question_check/);
    await expect(draw("own", "x".repeat(281))).rejects.toThrow(/draw_session_question_check/);
  });

  it("lets one person keep many own-deck draws on one day, beside their daily draw", async () => {
    await draw("own", null);
    await draw("own", null);
    await draw("daily", null, "sealed");
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from draw_session where user_id = 'u-o' and kind = 'own'`;
    expect(n!.n).toBeGreaterThanOrEqual(3);
  });

  it("lets an own-deck draw carry several paid readings", async () => {
    const [d] = await draw("own", null);
    await paid(d!.id, "ready");
    await paid(d!.id, "writing");
    const [n] = await sql<{ n: number }[]>`select count(*)::int as n from paid_reading where draw_session_id = ${d!.id}`;
    expect(n!.n).toBe(2);
  });

  it("keeps refunded readings when the draw is deleted", async () => {
    const [d] = await draw("own", null);
    await paid(d!.id, "refunded");
    await sql`delete from draw_session where id = ${d!.id}`;
    const rows = await sql<{ draw_session_id: string | null }[]>`select draw_session_id from paid_reading where status = 'refunded' and user_id = 'u-o'`;
    expect(rows.map((r) => r.draw_session_id)).toEqual([null]);
  });
});
