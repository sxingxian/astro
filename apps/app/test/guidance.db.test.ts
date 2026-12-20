import { createDb, eq, schema, sql } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { verifyCommitment } from "@astro/draw";
import { ORACLE_IDS } from "@astro/cards";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DrawError } from "@astro/app-core/draw/errors";
import { guidanceOrientations } from "@astro/app-core/draw/guidance";
import { getReading, pick, pickGuidance, startDraw, startSeason, type Actor } from "@astro/app-core/draw/service";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const noon = new Date("2026-12-09T04:00:00Z");
let n = 0;

async function member(role: "theme" | "advice" | "none" = "advice"): Promise<Actor & { kind: "user" }> {
  const id = `gm-${++n}-${Date.now()}`;
  await db.insert(schema.user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, timeZone: "Asia/Singapore", guidanceRole: role, readMode: role === "none" ? "tarot" : "both" }); // as migration 0043 sets it
  return { kind: "user", userId: id, timeZone: "Asia/Singapore" };
}
const setSwitch = (on: boolean) => db.execute(sql`insert into app_setting (key, value) values ('guidance_cards', ${JSON.stringify(on)}::jsonb) on conflict (key) do update set value = excluded.value`);
async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof DrawError) return e.code;
    throw e;
  }
  return "ok";
}

beforeAll(async () => {
  await resetAndMigrate(url);
});
beforeEach(async () => {
  await setSwitch(true);
});
afterAll(async () => {
  await db.$client.end();
});

describe("guidance card on free draws", () => {
  it("is never sealed while the switch is off, for guests, or for None", async () => {
    await setSwitch(false);
    expect((await startDraw(db, await member(), "one", noon)).guidance).toBeNull();
    await setSwitch(true);
    expect((await startDraw(db, { kind: "guest", guestHash: `g-${Date.now()}`, ipHash: "ip-g", timeZone: "UTC" }, "one", noon)).guidance).toBeNull();
    expect((await startDraw(db, await member("none"), "three", noon)).guidance).toBeNull();
  });

  it("seals 52 cards with an Advice draw, picked only once the tarot is complete", async () => {
    const a = await member("advice");
    const s = await startDraw(db, a, "one", noon);
    expect(s.guidance).toMatchObject({ role: "advice", source: "sealed", size: 52, picked: false, card: null, reveal: null });
    expect(s.guidance!.fingerprint).toMatch(/^[0-9a-f]{32}$/);
    expect(await code(pickGuidance(db, a, s.sessionId, 3, noon))).toBe("wrong_stage");
    await pick(db, a, s.sessionId, "single", [5], noon);
    const card = await pickGuidance(db, a, s.sessionId, 3, noon);
    expect(ORACLE_IDS).toContain(card.card.id);
    expect((await pickGuidance(db, a, s.sessionId, 3, noon)).card).toEqual(card.card); // the same pick again
    expect(await code(pickGuidance(db, a, s.sessionId, 4, noon))).toBe("stage_done");
    const r = await getReading(db, a, s.sessionId);
    expect(r.guidance).toMatchObject({ picked: true, card: card.card });
    expect(r.guidance!.reveal!.order[3]).toBe(card.card.id);
    expect(await verifyCommitment(r.guidance!.reveal!.order, guidanceOrientations(52), r.guidance!.reveal!.salt, r.guidance!.fingerprint!)).toBe(true);
  });

  it("makes the tarot wait for a Theme card", async () => {
    const a = await member("theme");
    const s = await startDraw(db, a, "three", noon);
    expect(s.guidance?.role).toBe("theme");
    expect(await code(pick(db, a, s.sessionId, "majors", [0, 1, 2], noon))).toBe("wrong_stage");
    await pickGuidance(db, a, s.sessionId, 51, noon);
    await pick(db, a, s.sessionId, "majors", [0, 1, 2], noon);
    expect((await pick(db, a, s.sessionId, "minors", [0, 1, 2], noon)).status).toBe("complete");
  });

  it("refuses a position outside the 52, and another person's reading", async () => {
    const a = await member("theme");
    const s = await startDraw(db, a, "one", noon);
    expect(await code(pickGuidance(db, a, s.sessionId, 52, noon))).toBe("bad_positions");
    expect(await code(pickGuidance(db, await member(), s.sessionId, 0, noon))).toBe("not_found");
  });

  it("keeps today's card when the switch goes off or the role changes", async () => {
    const a = await member("advice");
    const s = await startDraw(db, a, "one", noon);
    await setSwitch(false);
    await db.update(schema.user).set({ guidanceRole: "theme" }).where(eq(schema.user.id, a.userId));
    const again = await startDraw(db, a, "one", noon);
    expect(again.sessionId).toBe(s.sessionId);
    expect(again.guidance?.role).toBe("advice");
  });

  it("seals one with a seasonal spread", async () => {
    const a = await member("theme");
    const s = await startSeason(db, a, "new-year-2027", noon);
    expect(s.guidance).toMatchObject({ role: "theme", size: 52 });
    expect(await code(pick(db, a, s.sessionId, "single", [0, 1, 2], noon))).toBe("wrong_stage");
  });
});
