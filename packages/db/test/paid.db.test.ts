import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

class Rollback extends Error {}
/** Runs `fn` as `role` inside a transaction that is always rolled back. */
async function as<T>(role: "astro_web" | "astro_admin", fn: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  let out: T | undefined;
  await sql
    .begin(async (tx) => {
      await tx.unsafe(`set local role ${role}`);
      out = await fn(tx);
      throw new Rollback();
    })
    .catch((e: unknown) => {
      if (!(e instanceof Rollback)) throw e;
    });
  return out as T;
}
const denied = /permission denied/i;

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  await sql`insert into "user" (id, name, email, email_verified) values ('u-paid', 'Paid', 'paid@example.com', true)`;
  await sql`insert into price (product, spread, currency, amount_minor) values ('ai_reading', 'one', 'sgd', 400)`;
});
afterAll(async () => {
  await sql.end();
});

const reading = (question = "What should I focus on?", amount = 400) =>
  sql`insert into paid_reading (user_id, spread, question, currency, amount_minor, time_zone, local_day)
      values ('u-paid', 'one', ${question}, 'sgd', ${amount}, 'Asia/Singapore', '2026-11-29') returning id`;

describe("paid readings", () => {
  it("keeps one daily reading per spread per day, and paid readings don't count towards it", async () => {
    await sql`insert into draw_session (user_id, spread, local_day, time_zone, kind) values ('u-paid', 'three', '2026-11-29', 'Asia/Singapore', 'paid')`;
    await sql`insert into draw_session (user_id, spread, local_day, time_zone, kind) values ('u-paid', 'three', '2026-11-29', 'Asia/Singapore', 'paid')`;
    await sql`insert into draw_session (user_id, spread, local_day, time_zone) values ('u-paid', 'three', '2026-11-29', 'Asia/Singapore')`;
    await expect(sql`insert into draw_session (user_id, spread, local_day, time_zone) values ('u-paid', 'three', '2026-11-29', 'Asia/Singapore')`).rejects.toThrow(/draw_session_user_day_uq/);
  });

  it("lets the app's login create and update its paid readings, but not change prices", async () => {
    await as("astro_web", async (tx) => {
      const [r] = await tx`insert into paid_reading (user_id, spread, question, currency, amount_minor, time_zone, local_day)
        values ('u-paid', 'one', 'q', 'sgd', 400, 'UTC', '2026-11-29') returning id`;
      await tx`update paid_reading set status = 'picking', failures = '[]' where id = ${r!.id}`;
      await tx`update ai_service set last_error = 'server: busy', last_error_at = now(), cooldown_until = now()`;
      expect((await tx`select amount_minor from price`).length).toBe(1);
    });
    await expect(as("astro_web", (tx) => tx`update price set amount_minor = 1`)).rejects.toThrow(denied);
  });

  it("lets the portal's login see orders without their question or reading text", async () => {
    const [r] = await reading();
    await as("astro_admin", async (tx) => {
      expect((await tx`select id, status, amount_minor, failures from paid_reading where id = ${r!.id}`).length).toBe(1);
      await tx`update price set amount_minor = 500 where product = 'ai_reading'`;
      await tx`update paid_reading set status = 'refunding', refund_reason = 'manual' where id = ${r!.id}`;
    });
    await expect(as("astro_admin", (tx) => tx`select question from paid_reading`)).rejects.toThrow(denied);
    await expect(as("astro_admin", (tx) => tx`select draft from paid_reading`)).rejects.toThrow(denied);
    await expect(as("astro_admin", (tx) => tx`update paid_reading set question = 'x'`)).rejects.toThrow(denied);
  });

  it("refuses a paid reading with a question over 280 characters or an amount under 1", async () => {
    await expect(reading("x".repeat(281))).rejects.toThrow(/check/i);
    await expect(reading("")).resolves.toHaveLength(1); // a general reading of an own-deck draw has no question (7 Dec)
    await expect(reading("ok", 0)).rejects.toThrow(/check/i);
  });
});
