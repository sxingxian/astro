import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

class Rollback extends Error {}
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
  await sql`insert into "user" (id, name, email, email_verified) values ('u-p', 'Person', 'p@example.com', true), ('u-r', 'Reader', 'r@example.com', true)`;
});
afterAll(async () => {
  await sql.end();
});

const reading = async (status = "queued") =>
  (await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day)
      values ('u-p', 'reader', 'three', 'How can I rebuild trust?', 'sgd', 700, ${status}, 'Asia/Singapore', '2026-11-30') returning id`)[0]!.id;

describe("reader readings", () => {
  it("accepts the new reader statuses and refuses unknown ones", async () => {
    for (const s of ["offered", "queued", "claimed", "reader_picking", "checking", "follow_up", "answered"]) await reading(s);
    await expect(reading("lost")).rejects.toThrow(/paid_reading_status_check/);
    const id = await reading();
    await sql`update paid_reading set step = 'screen_1', refund_reason = 'no_reader' where id = ${id}`;
    await sql`update paid_reading set refund_reason = 'cancelled' where id = ${id}`;
  });

  it("keeps one earning and one reversal per reading at most", async () => {
    const id = await reading("ready");
    await sql`insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month) values (${id}, 'u-r', 'sgd', 420, 'earned', '2026-11-01')`;
    await expect(sql`insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month) values (${id}, 'u-r', 'sgd', 420, 'earned', '2026-11-01')`).rejects.toThrow(/duplicate key/);
    await sql`insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month) values (${id}, 'u-r', 'sgd', -420, 'reversed', '2026-12-01')`;
  });

  it("lets the app's login work reader readings and profiles, but not mark payouts", async () => {
    const id = await reading();
    await as("astro_web", async (tx) => {
      await tx`update paid_reading set status = 'claimed', reader_id = 'u-r', hold_until = now() where id = ${id}`;
      await tx`insert into reader_profile (user_id, display_name) values ('u-r', 'Mira')`;
      await tx`insert into reader_earning (reading_id, reader_id, currency, amount_minor, kind, month) values (${id}, 'u-r', 'sgd', 420, 'earned', '2026-11-01')`;
      await tx`update draw_session set source = 'reader_deck' where false`;
    });
    await expect(as("astro_web", (tx) => tx`insert into reader_payout (reader_id, currency, month, total_minor, paid_by) values ('u-r', 'sgd', '2026-11-01', 420, 'u-r')`)).rejects.toThrow(denied);
  });

  it("lets the portal see reader readings without question, reply or follow-up", async () => {
    await sql`insert into reader_profile (user_id, display_name) values ('u-r', 'Mira') on conflict do nothing`;
    const id = await reading();
    await as("astro_admin", async (tx) => {
      await tx`select status, reader_id, chosen_reader_id, hold_until, deadline_at, picked_by, misses from paid_reading where id = ${id}`;
      await tx`update paid_reading set reader_id = 'u-r', status = 'claimed', hold_until = now() where id = ${id}`;
      await tx`insert into reader_payout (reader_id, currency, month, total_minor, paid_by) values ('u-r', 'sgd', '2026-11-01', 420, 'u-r')`;
      await tx`update reader_profile set approved_at = now(), check_locked = false where user_id = 'u-r'`;
    });
    for (const col of ["reply", "reply_draft", "follow_up_question", "follow_up_answer", "follow_up_draft", "question"]) {
      await expect(as("astro_admin", (tx) => tx.unsafe(`select ${col} from paid_reading`))).rejects.toThrow(denied);
    }
  });

  it("refuses a follow-up question over 500 characters and a bio over 300", async () => {
    const id = await reading("ready");
    await expect(sql`update paid_reading set follow_up_question = ${"x".repeat(501)} where id = ${id}`).rejects.toThrow(/follow_up_question/);
    await expect(sql`insert into reader_profile (user_id, display_name, bio) values ('u-p', 'P', ${"x".repeat(301)})`).rejects.toThrow(/bio/);
  });
});
