import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";

// Three ways to read, Part A (spec 2026-12-20): the read mode, free oracle readings and own oracle deck logs, through
// the API as astro_web over the HTTPS stand-in.
const clock = Date.parse("2026-12-20T04:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const call = async (method: string, path: string, body: unknown, cookie = "") => {
  const res = await app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, env, run.ctx);
  await run.settle();
  return res;
};
const post = (path: string, body: unknown, cookie = "") => call("POST", path, body, cookie);
const put = (path: string, body: unknown, cookie = "") => call("PUT", path, body, cookie);
const get = (path: string, cookie = "") => app.request(path, { headers: { cookie } }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, on: boolean) => admin`insert into app_setting (key, value) values (${key}, ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  await setting("oracle_readings", true);
  await setting("guidance_cards", true);
});
afterAll(closeAll);

describe("the way to read on Today", () => {
  it("offers Oracle and Tarot + Oracle only while switched on, and remembers the choice", async () => {
    const p = await person();
    expect((await json(await get("/api/today", p.cookie))).read).toEqual({ mode: "tarot", oracleOffered: true });
    await setting("oracle_readings", false);
    expect((await put("/api/account/read-mode", { mode: "oracle" }, p.cookie)).status).toBe(409);
    await setting("oracle_readings", true);
    expect(await json(await put("/api/account/read-mode", { mode: "oracle" }, p.cookie))).toMatchObject({ ok: true, mode: "oracle" });
    expect((await json(await get("/api/today", p.cookie))).read.mode).toBe("oracle");
    // Switched off later: Today falls back to tarot, the stored choice stays.
    await setting("oracle_readings", false);
    expect((await json(await get("/api/today", p.cookie))).read.mode).toBe("tarot");
    await setting("guidance_cards", false);
    expect((await put("/api/account/read-mode", { mode: "both" }, p.cookie)).status).toBe(409);
    expect((await put("/api/account/read-mode", { mode: "nope" }, p.cookie)).status).toBe(400);
  });

  it("Tarot + Oracle seals the guidance role; Tarot seals none; the old role choice moves the mode too", async () => {
    const p = await person();
    await admin`update "user" set guidance_role = 'none' where id = ${p.uid}`;
    // None before: Tarot + Oracle starts on Advice.
    expect(await json(await put("/api/account/read-mode", { mode: "both" }, p.cookie))).toMatchObject({ role: "advice" });
    expect((await json(await post("/api/draw/start", { spread: "one" }, p.cookie))).guidance).toMatchObject({ role: "advice" });
    // Tarot: the open, untouched draw loses its card.
    await put("/api/account/read-mode", { mode: "tarot" }, p.cookie);
    expect((await json(await post("/api/draw/start", { spread: "one" }, p.cookie))).guidance).toBeNull();
    await put("/api/account/guidance", { choice: "theme" }, p.cookie);
    expect((await json(await get("/api/today", p.cookie))).read.mode).toBe("both");
    await put("/api/account/guidance", { choice: "none" }, p.cookie);
    expect((await json(await get("/api/today", p.cookie))).read.mode).toBe("tarot");
  });
});

describe("free oracle readings", () => {
  it("an oracle card of the day: sealed, upright, its own daily allowance, never a guidance card", async () => {
    const p = await person();
    await put("/api/account/read-mode", { mode: "both" }, p.cookie);
    const start = await json(await post("/api/draw/start", { spread: "oracle_one" }, p.cookie));
    expect(start).toMatchObject({ spread: "oracle_one", deck: "astro_oracle", status: "picking", guidance: null });
    expect(start.decks).toEqual([expect.objectContaining({ stage: "oracle", size: 52, picks: [] })]);
    const picked = await json(await post("/api/draw/pick", { sessionId: start.sessionId, stage: "oracle", positions: [12] }, p.cookie));
    expect(picked).toMatchObject({ status: "complete", cards: [{ position: 12, orientation: "upright" }] });
    expect(picked.cards[0].cardId).toMatch(/^oracle-/);
    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect(reading.reveal[0].orientations.every((o: string) => o === "upright")).toBe(true);
    // Once a day; the tarot card of the day is separate.
    expect((await post("/api/draw/start", { spread: "oracle_one" }, p.cookie)).status).toBe(409);
    expect((await post("/api/draw/start", { spread: "one" }, p.cookie)).status).toBe(200);
    const today = await json(await get("/api/today", p.cookie));
    expect(today.oracleOne).toMatchObject({ sessionId: start.sessionId, status: "complete" });
    expect(today.oracleThree).toBeNull();
  });

  it("Oracle three: three cards picked in one go, in order", async () => {
    const p = await person();
    const start = await json(await post("/api/draw/start", { spread: "oracle_three" }, p.cookie));
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "oracle", positions: [1, 2] }, p.cookie)).status).toBe(400);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [1] }, p.cookie)).status).toBe(409);
    const picked = await json(await post("/api/draw/pick", { sessionId: start.sessionId, stage: "oracle", positions: [40, 3, 17] }, p.cookie));
    expect(picked.cards.map((c: { position: number }) => c.position)).toEqual([40, 3, 17]);
    expect(picked.status).toBe("complete");
    // Journal: an Oracle filter with the cards' names.
    const list = await json(await get("/api/journal?filter=oracle", p.cookie));
    expect(list.items).toEqual([expect.objectContaining({ id: start.sessionId, spread: "oracle_three" })]);
    expect(list.items[0].cardNames).toHaveLength(3);
    // Patterns: counted among the oracle cards, not the tarot.
    const pat = await json(await get("/api/patterns?range=all", p.cookie));
    expect(pat).toMatchObject({ readings: 0, cards: 0, guidance: { readings: 1 } });
    expect(pat.guidance.top).toHaveLength(3);
  });

  it("guests can't draw oracle readings; switched off, only today's started one opens", async () => {
    const guest = await post("/api/draw/start", { spread: "oracle_one" });
    expect(guest.status).toBe(403);
    const p = await person();
    const started = await json(await post("/api/draw/start", { spread: "oracle_one" }, p.cookie));
    await setting("oracle_readings", false);
    expect((await json(await post("/api/draw/start", { spread: "oracle_one" }, p.cookie))).sessionId).toBe(started.sessionId);
    const refused = await post("/api/draw/start", { spread: "oracle_three" }, p.cookie);
    expect(refused.status).toBe(409);
    expect((await json(refused)).error).toBe("oracle_off");
  });

  it("the database keeps guidance cards, guests and partners off oracle readings", async () => {
    const p = await person();
    const s = await json(await post("/api/draw/start", { spread: "oracle_one" }, p.cookie));
    await expect(admin`insert into guidance_card (session_id, role, source, card_name) values (${s.sessionId}, 'advice', 'own_deck', 'X')`).rejects.toThrow(/no guidance card/);
    await expect(admin`insert into draw_session (guest_hash, spread, local_day, time_zone, deck) values ('g', 'oracle_one', '2026-12-20', 'UTC', 'astro_oracle')`).rejects.toThrow(/draw_session_oracle_check/);
    await expect(admin`insert into draw_session (user_id, spread, local_day, time_zone, deck) values (${p.uid}, 'oracle_one', '2026-12-21', 'UTC', 'astro')`).rejects.toThrow(/draw_session_oracle_check/);
    await expect(admin`update draw_deck set orientations[1] = 'reversed' where session_id = ${s.sessionId}`).rejects.toThrow(/draw_deck_oracle_check/);
  });
});

describe("logging your own oracle deck", () => {
  it("saves 1–3 typed cards with your words, in the Journal, without using a draw", async () => {
    const p = await person();
    const out = await post("/api/own/oracle", { deckName: "  My moon deck ", cards: [{ cardName: "The Open Gate", message: "Go through." }, { cardName: "Still Water" }], question: "This week?" }, p.cookie);
    expect(out.status).toBe(200);
    const { id } = await json(out);
    const view = await json(await get(`/api/own/${id}`, p.cookie));
    expect(view.oracleCards).toEqual([{ cardName: "The Open Gate", message: "Go through." }, { cardName: "Still Water", message: null }]);
    expect(view.reading).toMatchObject({ spread: "oracle_own", deck: "own_oracle", kind: "own", decks: [] });
    const [u] = await admin<{ name: string }[]>`select oracle_deck_name as name from "user" where id = ${p.uid}`;
    expect(u?.name).toBe("My moon deck");
    const list = await json(await get("/api/journal?filter=oracle", p.cookie));
    expect(list.items[0]).toMatchObject({ id, spread: "oracle_own", cardNames: ["The Open Gate", "Still Water"], own: { question: "This week?" } });
    // Still free to draw today's oracle card; no AI reading of an own oracle log yet (Part C).
    expect((await post("/api/draw/start", { spread: "oracle_one" }, p.cookie)).status).toBe(200);
    expect((await post(`/api/own/${id}/checkout`, { question: "" }, p.cookie)).status).toBeGreaterThanOrEqual(400);
    // Download my data: the typed cards and words.
    const exp = await json(await get("/api/export?part=readings", p.cookie));
    expect(exp.rows.find((r: { spread: string }) => r.spread === "oracle_own").cards).toEqual([{ place: "card 1", name: "The Open Gate", words: "Go through." }, { place: "card 2", name: "Still Water", words: null }]);
  });

  it("refuses too many cards, empty names and hidden characters", async () => {
    const p = await person();
    expect((await post("/api/own/oracle", { cards: [] }, p.cookie)).status).toBe(400);
    expect((await post("/api/own/oracle", { cards: [1, 2, 3, 4].map((n) => ({ cardName: `C${n}` })) }, p.cookie)).status).toBe(400);
    expect((await post("/api/own/oracle", { cards: [{ cardName: "  " }] }, p.cookie)).status).toBe(422);
    expect((await post("/api/own/oracle", { cards: [{ cardName: "A\u202eB" }] }, p.cookie)).status).toBe(422);
    expect((await post("/api/own/oracle", { cards: [{ cardName: "x".repeat(61) }] }, p.cookie)).status).toBe(422);
    expect((await post("/api/own/oracle", { cards: [{ cardName: "Fine" }] })).status).toBe(401);
  });
});
