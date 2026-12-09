import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAndMigrate } from "./helpers";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const sql = postgres(url, { max: 1, onnotice: () => {} });

const order = Array.from({ length: 52 }, (_, i) => `oracle-${i}`);
let n = 0;
async function draw(): Promise<string> {
  const u = `gc-${++n}`;
  await sql`insert into "user" (id, name, email) values (${u}, ${u}, ${`${u}@example.com`})`;
  const [s] = await sql<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone) values (${u}, 'one', '2026-12-09', 'UTC') returning id`;
  return s!.id;
}

beforeAll(async () => {
  await resetAndMigrate(url);
});
afterAll(async () => {
  await sql.end();
});

describe("guidance_card", () => {
  it("holds one sealed card per draw", async () => {
    const id = await draw();
    await sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint) values (${id}, 'advice', 'sealed', ${order}, 'salt', ${"a".repeat(32)})`;
    await expect(sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint) values (${id}, 'theme', 'sealed', ${order}, 'salt', ${"a".repeat(32)})`).rejects.toThrow(/unique/i);
  });

  it("refuses a sealed card that isn't a full 52-card shuffle, or a pick outside it", async () => {
    const id = await draw();
    await expect(sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint) values (${id}, 'advice', 'sealed', ${order.slice(1)}, 'salt', ${"a".repeat(32)})`).rejects.toThrow(/check/i);
    await expect(sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint, pick, picked_at) values (${id}, 'advice', 'sealed', ${order}, 'salt', ${"a".repeat(32)}, 52, now())`).rejects.toThrow(/check/i);
    await expect(sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint, pick) values (${id}, 'advice', 'sealed', ${order}, 'salt', ${"a".repeat(32)}, 3)`).rejects.toThrow(/check/i);
  });

  it("keeps typed cards to their limits and never sealed", async () => {
    const id = await draw();
    await expect(sql`insert into guidance_card (session_id, role, source, card_name) values (${id}, 'theme', 'own_deck', '')`).rejects.toThrow(/check/i);
    await expect(sql`insert into guidance_card (session_id, role, source, card_name, message) values (${id}, 'theme', 'own_deck', 'Slow Water', ${"x".repeat(281)})`).rejects.toThrow(/check/i);
    await expect(sql`insert into guidance_card (session_id, role, source, card_name, "order") values (${id}, 'theme', 'own_deck', 'Slow Water', ${order})`).rejects.toThrow(/check/i);
    await sql`insert into guidance_card (session_id, role, source, deck_name, card_name, message) values (${id}, 'theme', 'own_deck', 'My moon oracle', 'Slow Water', 'Let it settle.')`;
  });

  it("needs exactly one link, and a role unless it's a paid reading's", async () => {
    await expect(sql`insert into guidance_card (role, source, "order", salt, fingerprint) values ('advice', 'sealed', ${order}, 'salt', ${"a".repeat(32)})`).rejects.toThrow(/check/i);
    const id = await draw();
    await expect(sql`insert into guidance_card (session_id, source, "order", salt, fingerprint) values (${id}, 'sealed', ${order}, 'salt', ${"a".repeat(32)})`).rejects.toThrow(/check/i);
  });

  it("goes with its draw", async () => {
    const id = await draw();
    await sql`insert into guidance_card (session_id, role, source, "order", salt, fingerprint) values (${id}, 'advice', 'sealed', ${order}, 'salt', ${"a".repeat(32)})`;
    await sql`delete from draw_session where id = ${id}`;
    expect((await sql`select 1 from guidance_card where session_id = ${id}`).length).toBe(0);
  });

  it("keeps the person's choice to the three values", async () => {
    await expect(sql`insert into "user" (id, name, email, guidance_role) values ('gc-x', 'x', 'gcx@example.com', 'maybe')`).rejects.toThrow(/check/i);
  });

  it("still starts draws with the 12-argument start_draw during a deploy", async () => {
    await sql`insert into "user" (id, name, email) values ('gc-old', 'old', 'gcold@example.com')`;
    const decks = JSON.stringify([{ stage: "single", order: ["the-star"], orientations: ["upright"], salt: "s", fingerprint: "f".repeat(32) }]);
    const [r] = await sql`select start_draw('gc-old', null, null, 'one', '2026-12-09', 'UTC', now(), '2026-12-09', now(), 3, ${decks}::text::jsonb, 'astro') as r`;
    expect((r!.r as { session: { user_id: string } }).session.user_id).toBe("gc-old");
  });

  it("seals the guidance card with a new draw in the 13-argument start_draw", async () => {
    await sql`insert into "user" (id, name, email) values ('gc-new', 'new', 'gcnew@example.com')`;
    const decks = JSON.stringify([{ stage: "single", order: ["the-star"], orientations: ["upright"], salt: "s", fingerprint: "f".repeat(32) }]);
    const g = JSON.stringify({ role: "theme", order, salt: "gs", fingerprint: "e".repeat(32) });
    const [r] = await sql`select start_draw('gc-new', null, null, 'one', '2026-12-09', 'UTC', now(), '2026-12-09', now(), 3, ${decks}::text::jsonb, 'astro', ${g}::text::jsonb) as r`;
    const out = r!.r as { guidance: { role: string; source: string; pick: number | null } };
    expect(out.guidance).toMatchObject({ role: "theme", source: "sealed", pick: null });
    // Asked again the same day: the same draw and card come back, nothing new is sealed.
    const [again] = await sql`select start_draw('gc-new', null, null, 'one', '2026-12-09', 'UTC', now(), '2026-12-09', now(), 3, ${decks}::text::jsonb, 'astro', ${JSON.stringify({ role: "advice", order, salt: "x", fingerprint: "d".repeat(32) })}::text::jsonb) as r`;
    expect((again!.r as { guidance: { role: string } }).guidance.role).toBe("theme");
  });
});
