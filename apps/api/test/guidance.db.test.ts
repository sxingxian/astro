import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { majors, minors } from "@astro/cards";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";
import { readerWithProfile } from "./paid-fixtures";

// Guidance card, Part A (spec 2026-12-09): the Today choice, sealing with a draw and the pick order, through the API as
// astro_web over the HTTPS stand-in (so that role runs the 13-argument start_draw).
const clock = Date.parse("2026-12-09T04:00:00Z");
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
const offer = (on: boolean) => admin`insert into app_setting (key, value) values ('guidance_cards', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("guidance card on Today and free draws", () => {
  it("offers the choice only while the switch is on, and saves it", async () => {
    const p = await person();
    await offer(false);
    expect((await json(await get("/api/today", p.cookie))).guidance).toEqual({ offered: false, choice: "advice" });
    expect((await put("/api/account/guidance", { choice: "theme" }, p.cookie)).status).toBe(409);
    await offer(true);
    expect((await put("/api/account/guidance", { choice: "theme" }, p.cookie)).status).toBe(200);
    expect((await json(await get("/api/today", p.cookie))).guidance).toEqual({ offered: true, choice: "theme" });
    expect((await put("/api/account/guidance", { choice: "maybe" }, p.cookie)).status).toBe(400);
  });

  it("seals a Theme card first; the tarot waits for it; then reveals it on the reading", async () => {
    await offer(true);
    const p = await person();
    await put("/api/account/guidance", { choice: "theme" }, p.cookie);
    const start = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(start.guidance).toMatchObject({ role: "theme", size: 52, picked: false, card: null });
    expect(start.guidance.reveal).toBeNull();
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [0] }, p.cookie)).status).toBe(409);
    const g = await json(await post("/api/draw/guidance", { sessionId: start.sessionId, position: 7 }, p.cookie));
    expect(g.card.id).toMatch(/^oracle-/);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [0] }, p.cookie)).status).toBe(200);
    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect(reading.guidance).toMatchObject({ role: "theme", picked: true, card: { id: g.card.id, position: 7 } });
    expect(reading.guidance.reveal.order).toHaveLength(52);
  });

  it("Both: a Theme card first and an Advice card after the tarot, from one shuffle, never the same card", async () => {
    await offer(true);
    const p = await person();
    expect((await put("/api/account/guidance", { choice: "both" }, p.cookie)).status).toBe(200);
    const start = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(start.guidance).toMatchObject({ role: "theme", picked: false, reveal: null, then: { role: "advice", picked: false, card: null } });
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [0] }, p.cookie)).status).toBe(409);
    const theme = await json(await post("/api/draw/guidance", { sessionId: start.sessionId, position: 7 }, p.cookie));
    expect(theme.card).toMatchObject({ position: 7, role: "theme" });
    // The Advice card waits for the tarot; the Theme pick repeated is a retry, not a second card.
    expect((await post("/api/draw/guidance", { sessionId: start.sessionId, position: 9 }, p.cookie)).status).toBe(409);
    expect((await json(await post("/api/draw/guidance", { sessionId: start.sessionId, position: 7 }, p.cookie))).card.role).toBe("theme");
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [0] }, p.cookie)).status).toBe(200);
    // Not the Theme card's place again, but any other.
    expect((await json(await post("/api/draw/guidance", { sessionId: start.sessionId, position: 7 }, p.cookie))).card.role).toBe("theme");
    const advice = await json(await post("/api/draw/guidance", { sessionId: start.sessionId, position: 9 }, p.cookie));
    expect(advice.card).toMatchObject({ position: 9, role: "advice" });
    expect(advice.card.id).not.toBe(theme.card.id);
    expect((await post("/api/draw/guidance", { sessionId: start.sessionId, position: 10 }, p.cookie)).status).toBe(409);
    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect(reading.guidance).toMatchObject({ role: "theme", card: { id: theme.card.id }, then: { role: "advice", picked: true, card: { id: advice.card.id, position: 9 } } });
    expect(reading.guidance.reveal.order[9]).toBe(advice.card.id);
    // The database holds the rule too.
    await expect(admin`update guidance_card set advice_pick = pick where session_id = ${start.sessionId}`).rejects.toThrow(/guidance_card_both_check/);
  });

  it("a choice changed after opening a draw reaches it while nothing is picked (the reported bug)", async () => {
    await offer(true);
    const p = await person();
    await put("/api/account/guidance", { choice: "theme" }, p.cookie);
    const opened = await json(await post("/api/draw/start", { spread: "one" }, p.cookie)); // opening the draw page
    expect(opened.guidance).toMatchObject({ role: "theme" });
    // Back on Today: None. Continuing the reading has no guidance card, and the tarot can be picked at once.
    expect(await json(await put("/api/account/guidance", { choice: "none" }, p.cookie))).toMatchObject({ kept: 0 });
    const again = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(again.sessionId).toBe(opened.sessionId);
    expect(again.guidance).toBeNull();
    // Advice now: a fresh sealed card, drawn after the tarot; then Theme just swaps the role of the same shuffle.
    await put("/api/account/guidance", { choice: "advice" }, p.cookie);
    const advice = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(advice.guidance).toMatchObject({ role: "advice", size: 52, picked: false });
    await put("/api/account/guidance", { choice: "theme" }, p.cookie);
    const theme = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(theme.guidance).toMatchObject({ role: "theme", fingerprint: advice.guidance.fingerprint });
  });

  it("leaves a reading with a card already picked as it is, and says so", async () => {
    await offer(true);
    const p = await person();
    await put("/api/account/guidance", { choice: "advice" }, p.cookie);
    const start = await json(await post("/api/draw/start", { spread: "three" }, p.cookie));
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [0, 1, 2] }, p.cookie)).status).toBe(200);
    expect(await json(await put("/api/account/guidance", { choice: "none" }, p.cookie))).toMatchObject({ kept: 1 });
    expect((await json(await get(`/api/draw/${start.sessionId}`, p.cookie))).guidance).toMatchObject({ role: "advice", picked: false });
    // Choosing Advice again matches the reading: nothing to report.
    expect(await json(await put("/api/account/guidance", { choice: "advice" }, p.cookie))).toMatchObject({ kept: 0 });
  });

  it("refuses guidance picks from guests, strangers and out of range", async () => {
    await offer(true);
    const p = await person();
    const start = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    const other = await person();
    expect((await post("/api/draw/guidance", { sessionId: start.sessionId, position: 1 }, other.cookie)).status).toBe(404);
    expect((await post("/api/draw/guidance", { sessionId: start.sessionId, position: 52 }, p.cookie)).status).toBe(400);
    expect((await post("/api/draw/guidance", { sessionId: start.sessionId, position: 1 })).status).toBe(404);
  });
});

const pairs = [majors[7]!.id, minors[7]!.id, majors[9]!.id, minors[20]!.id, majors[8]!.id, minors[33]!.id].map((card) => ({ card, reversed: false }));

describe("guidance card on logs", () => {
  it("draws a sealed Astro Oracle card on a logged draw, picked afterwards; only while it's offered", async () => {
    await offer(false);
    const off = await person();
    expect((await post("/api/own", { spread: "three", positions: pairs, guidance: { kind: "astro", role: "advice" } }, off.cookie)).status).toBe(409);
    expect((await json(await get("/api/log-deck", off.cookie))).guidanceOffered).toBe(false);
    await offer(true);
    const p = await person();
    const { id } = await json(await post("/api/own", { spread: "three", positions: pairs, guidance: { kind: "astro", role: "advice" } }, p.cookie));
    const view = await json(await get(`/api/own/${id}`, p.cookie));
    expect(view.reading.guidance).toMatchObject({ role: "advice", source: "sealed", size: 52, picked: false });
    const g = await json(await post("/api/draw/guidance", { sessionId: id, position: 0 }, p.cookie));
    expect(g.card.id).toMatch(/^oracle-/);
  });

  it("keeps a typed card from the person's own deck as their words, and remembers the deck name", async () => {
    const p = await person();
    const guidance = { kind: "own", role: "theme", deckName: "  My moon oracle ", cardName: "Slow Water", message: "Let it settle." };
    const { id } = await json(await post("/api/own", { spread: "three", positions: pairs, guidance }, p.cookie));
    const view = await json(await get(`/api/own/${id}`, p.cookie));
    expect(view.reading.guidance).toMatchObject({ role: "theme", source: "own_deck", size: 0, typed: { deckName: "My moon oracle", cardName: "Slow Water", message: "Let it settle." } });
    expect((await admin<{ n: string }[]>`select oracle_deck_name as n from "user" where id = ${p.uid}`)[0]!.n).toBe("My moon oracle");
    // A typed card is never sealed, so there's nothing to draw.
    expect((await post("/api/draw/guidance", { sessionId: id, position: 0 }, p.cookie)).status).toBe(404);
  });

  it("refuses typed cards that are empty, too long or carry hidden characters", async () => {
    const p = await person();
    for (const g of [{ cardName: " " }, { cardName: "x".repeat(61) }, { cardName: "Slow\u202eWater" }, { cardName: "ok", message: "y".repeat(281) }]) {
      const res = await post("/api/own", { spread: "three", positions: pairs, guidance: { kind: "own", role: "advice", ...g } }, p.cookie);
      expect([400, 422], JSON.stringify(g)).toContain(res.status);
    }
    expect((await admin`select 1 from guidance_card g join draw_session s on s.id = g.session_id where s.user_id = ${p.uid}`).length).toBe(0);
  });

  it("lets readers note an oracle card in their outside-readings log", async () => {
    const r = await person({ reader: true });
    const entry = {
      readOn: "2026-12-08", place: "online", name: "Jun", consent: true, spread: "one",
      cards: { positions: [{ label: "Card", card: { id: "the-star", reversed: false } }], extras: [] },
      guidance: { role: "advice", deckName: "Moon deck", cardName: "Slow Water", message: "Wait for it." }
    };
    const { id } = await json(await post("/api/reader/log", entry, r.cookie));
    const saved = await json(await get(`/api/reader/log/${id}`, r.cookie));
    expect(saved.guidance).toEqual({ role: "advice", deckName: "Moon deck", cardName: "Slow Water", message: "Wait for it." });
  });
});

describe("readers who read oracle cards", () => {
  it("saves the Desk switch at once and shows it on the profile", async () => {
    const r = await readerWithProfile(person);
    await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
    expect((await json(await get("/api/desk", r.cookie))).profile.readsOracle).toBe(false);
    expect((await put("/api/desk/oracle", { on: true }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile.readsOracle).toBe(true);
    const someone = await person();
    expect((await put("/api/desk/oracle", { on: true }, someone.cookie)).status).toBe(404);
  });
});
