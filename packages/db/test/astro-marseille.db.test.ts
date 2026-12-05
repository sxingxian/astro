import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

// Astro Marseille: the deck columns and the start_draw overload (migration 0022).

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

beforeAll(async () => {
  await sql.unsafe(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'astro_web') then create role astro_web login password 'astro_web'; end if;
    if not exists (select 1 from pg_roles where rolname = 'astro_admin') then create role astro_admin login password 'astro_admin'; end if;
  end $$`);
  await resetAndMigrate(url);
  for (const id of ["u-m1", "u-m2", "u-m3", "u-m4"]) {
    await sql`insert into "user" (id, name, email, email_verified) values (${id}, 'M', ${id + "@example.com"}, true)`;
  }
});
afterAll(async () => {
  await sql.end();
});

const insertDraw = (source: string, deck: string | null) =>
  sql`insert into draw_session (user_id, spread, local_day, time_zone, source, deck, kind)
      values ('u-m1', 'one', '2027-03-01', 'UTC', ${source}, ${deck}, 'paid')`;

const decks = JSON.stringify([{ stage: "single", order: ["a", "b"], orientations: ["up", "up"], salt: "s", fingerprint: "f" }]);

describe("user.deck", () => {
  it("defaults to astro and accepts only astro and astro_marseille", async () => {
    const [u] = await sql`select deck from "user" where id = 'u-m1'`;
    expect(u?.deck).toBe("astro");
    await sql`update "user" set deck = 'astro_marseille' where id = 'u-m1'`;
    await sql`update "user" set deck = 'astro' where id = 'u-m1'`;
    await expect(sql`update "user" set deck = 'medieval_feathers' where id = 'u-m1'`).rejects.toThrow(/user_deck_check/);
    await expect(sql`update "user" set deck = 'nope' where id = 'u-m1'`).rejects.toThrow(/user_deck_check/);
  });
});

describe("draw_session_deck_check", () => {
  it("allows astro_marseille only on sealed draws", async () => {
    await insertDraw("sealed", "astro_marseille");
    await expect(insertDraw("own_deck", "astro_marseille")).rejects.toThrow(/draw_session_deck_check/);
    await expect(insertDraw("reader_deck", "astro_marseille")).rejects.toThrow(/draw_session_deck_check/);
  });
  it("allows medieval_feathers only on own_deck and reader_deck", async () => {
    await insertDraw("own_deck", "medieval_feathers");
    await insertDraw("reader_deck", "medieval_feathers");
    await expect(insertDraw("sealed", "medieval_feathers")).rejects.toThrow(/draw_session_deck_check/);
  });
  it("allows astro anywhere", async () => {
    for (const s of ["sealed", "own_deck", "reader_deck"]) await insertDraw(s, "astro");
  });
});

describe("start_draw", () => {
  const call = (user: string, deck: string | null) =>
    deck === null
      ? sql`select start_draw(${user}, null, 'iph', 'one', '2027-04-01'::date, 'UTC', '2027-04-01T10:00:00Z'::timestamptz, '2027-04-01'::date, '2027-03-01T00:00:00Z'::timestamptz, 5::int, ${decks}::text::jsonb) as r`
      : sql`select start_draw(${user}, null, 'iph', 'one', '2027-04-01'::date, 'UTC', '2027-04-01T10:00:00Z'::timestamptz, '2027-04-01'::date, '2027-03-01T00:00:00Z'::timestamptz, 5::int, ${decks}::text::jsonb, ${deck}::text) as r`;

  it("the 12-argument overload stores the deck", async () => {
    const { r } = (await call("u-m2", "astro_marseille"))[0]!;
    expect(r.session.deck).toBe("astro_marseille");
    const [row] = await sql`select deck from draw_session where user_id = 'u-m2'`;
    expect(row?.deck).toBe("astro_marseille");
    const [c] = await sql`select count(*)::int as n from draw_deck where session_id = ${r.session.id}`;
    expect(c?.n).toBe(1);
  });

  it("the 11-argument function still works and stores astro", async () => {
    const { r } = (await call("u-m3", null))[0]!;
    expect(r.session.deck).toBe("astro");
  });

  it("an existing day's reading is returned unchanged by the new overload", async () => {
    const { r } = (await call("u-m2", "astro"))[0]!;
    expect(r.session.deck).toBe("astro_marseille");
  });
});
