import { drawPools } from "@astro/cards";
import { drawnCards } from "@astro/app-core/paid/cards";
import { getMeaning } from "@astro/meanings";
import { marseilleMeaning } from "@astro/meanings/marseille";
import { markPaid } from "@astro/app-core/paid/checkout";
import { readerPickSealed } from "@astro/app-core/paid/reader/draw";
import { resetAndMigrate } from "@astro/db/testing";
import { verifyCommitment } from "@astro/draw";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";
import { awaitingReading, readerWithProfile, seedPaidSetup, seedReaderSetup } from "./paid-fixtures";

// Astro Marseille (Part B, Task 5): the person's chosen deck in sealed draws, the owner's switch and the deck choice.
// Every request goes through the HTTPS stand-in as the astro_web role, so it also proves that role can run the
// 12-argument start_draw.

// Noon on 5 Feb 2027 in Singapore: Lunar New Year 2027 is open, so a seasonal spread can start too.
const clock = Date.parse("2027-02-05T04:00:00Z");
const NOW = new Date(clock);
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

const offer = (on: boolean) => admin`insert into app_setting (key, value) values ('astro_marseille', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const choose = (uid: string, deck: string) => admin`update "user" set deck = ${deck} where id = ${uid}`;
const sessionDeck = async (sid: string) => (await admin<{ deck: string }[]>`select deck from draw_session where id = ${sid}`)[0]!.deck;
const sizes = async (sid: string) => (await admin<{ stage: string; n: number }[]>`select stage, cardinality("order") as n from draw_deck where session_id = ${sid} order by stage`).map((d) => [d.stage, d.n]);

/** A signed-in person who has chosen this deck. */
async function chosen(deck: "astro" | "astro_marseille") {
  const p = await person();
  await choose(p.uid, deck);
  return p;
}

const AM = drawPools("astro_marseille");

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("sealed draws from Astro Marseille", () => {
  it("one card shuffles 80 cards, and Verify gets an order of 80 that matches its fingerprint", async () => {
    await offer(true);
    const p = await chosen("astro_marseille");
    const start = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(start.decks).toHaveLength(1);
    expect(start.decks[0]).toMatchObject({ stage: "single", size: 80, picks: [] });
    // The draw screen knows the deck while the cards are face down (its 80-card wording).
    expect(start.deck).toBe("astro_marseille");
    expect(await sessionDeck(start.sessionId)).toBe("astro_marseille");
    // The last position exists only in an 80-card deck.
    const picked = await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [79] }, p.cookie);
    expect(picked.status).toBe(200);
    expect((await json(picked)).status).toBe("complete");

    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect(reading.deck).toBe("astro_marseille");
    const [deck] = reading.reveal;
    expect(deck.order).toHaveLength(80);
    expect([...deck.order].sort()).toEqual([...AM.all].sort());
    expect(await verifyCommitment(deck.order, deck.orientations, deck.salt, start.decks[0].fingerprint)).toBe(true);
    // The Journal tags it, and Today's card carries its deck.
    const item = (await json(await get("/api/journal", p.cookie))).items.find((x: { id: string }) => x.id === start.sessionId);
    expect(item).toMatchObject({ drawDeck: "astro_marseille" });
    expect(item.physicalDeck).toBeUndefined();
    expect((await json(await get("/api/today", p.cookie))).one).toMatchObject({ sessionId: start.sessionId, deck: "astro_marseille" });
  });

  it("Three pairs shuffles 24 trumps and 56 Minors; trump position 23 is accepted and 24 refused", async () => {
    await offer(true);
    const p = await chosen("astro_marseille");
    const start = await json(await post("/api/draw/start", { spread: "three" }, p.cookie));
    expect(start.decks.map((d: { stage: string; size: number }) => [d.stage, d.size])).toEqual([["majors", 24], ["minors", 56]]);
    expect(await sizes(start.sessionId)).toEqual([["majors", 24], ["minors", 56]]);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [24, 0, 1] }, p.cookie)).status).toBe(400);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [80, 0, 1] }, p.cookie)).status).toBe(400);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [23, 0, 1] }, p.cookie)).status).toBe(200);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "minors", positions: [56, 0, 1] }, p.cookie)).status).toBe(400);
    expect((await json(await post("/api/draw/pick", { sessionId: start.sessionId, stage: "minors", positions: [55, 0, 1] }, p.cookie))).status).toBe("complete");
    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect([...reading.reveal[0].order].sort()).toEqual([...AM.trumps].sort());
    expect([...reading.reveal[1].order].sort()).toEqual([...AM.minors].sort());
  });

  it("an Astro deck's trump stage still refuses position 22", async () => {
    await offer(true);
    const p = await chosen("astro");
    const start = await json(await post("/api/draw/start", { spread: "three" }, p.cookie));
    expect(start.decks.map((d: { size: number }) => d.size)).toEqual([22, 56]);
    expect(await sessionDeck(start.sessionId)).toBe("astro");
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [22, 0, 1] }, p.cookie)).status).toBe(400);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [21, 0, 1] }, p.cookie)).status).toBe(200);
  });

  it("a seasonal spread shuffles 80 cards", async () => {
    await offer(true);
    const p = await chosen("astro_marseille");
    const start = await json(await post("/api/season/start", { key: "lny-2027" }, p.cookie));
    expect(start.decks[0]).toMatchObject({ stage: "single", size: 80 });
    expect(await sessionDeck(start.sessionId)).toBe("astro_marseille");
    expect((await json(await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [79, 78, 1, 2] }, p.cookie))).status).toBe("complete");
  });
});

describe("changing deck", () => {
  it("counts from the next draw: today's card stays as drawn and no new draw is given", async () => {
    await offer(true);
    const p = await chosen("astro");
    const start = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(start.decks[0].size).toBe(78);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "single", positions: [5] }, p.cookie)).status).toBe(200);
    expect((await put("/api/account/deck", { deck: "astro_marseille" }, p.cookie)).status).toBe(200);
    // The next draw's deck changes; today's card keeps its own, which Today shows beside it.
    expect(await json(await get("/api/today", p.cookie))).toMatchObject({ deck: "astro_marseille", one: { sessionId: start.sessionId, deck: "astro" } });
    const again = await post("/api/draw/start", { spread: "one" }, p.cookie);
    expect(again.status).toBe(409);
    expect(await json(again)).toMatchObject({ error: "daily_limit", sessionId: start.sessionId });
    expect((await json(await get(`/api/draw/${start.sessionId}`, p.cookie))).deck).toBe("astro");
    expect(await sessionDeck(start.sessionId)).toBe("astro");
  });

  it("a draw started before the switch goes off is picked on its own deck; the next one is Astro's", async () => {
    await offer(true);
    const p = await chosen("astro_marseille");
    const start = await json(await post("/api/draw/start", { spread: "three" }, p.cookie));
    expect(start.decks.map((d: { size: number }) => d.size)).toEqual([24, 56]);
    await offer(false);
    expect((await post("/api/draw/pick", { sessionId: start.sessionId, stage: "majors", positions: [23, 22, 0] }, p.cookie)).status).toBe(200);
    expect((await json(await post("/api/draw/pick", { sessionId: start.sessionId, stage: "minors", positions: [1, 2, 3] }, p.cookie))).status).toBe("complete");
    const reading = await json(await get(`/api/draw/${start.sessionId}`, p.cookie));
    expect(reading.deck).toBe("astro_marseille");
    expect(reading.reveal.map((d: { order: string[] }) => d.order.length)).toEqual([24, 56]);

    expect((await json(await get("/api/today", p.cookie))).deck).toBe("astro");
    const next = await json(await post("/api/draw/start", { spread: "one" }, p.cookie));
    expect(next.decks[0].size).toBe(78);
    expect(await sessionDeck(next.sessionId)).toBe("astro");
    // The choice is kept for when the switch is back on.
    expect((await admin<{ deck: string }[]>`select deck from "user" where id = ${p.uid}`)[0]!.deck).toBe("astro_marseille");
    expect(await json(await get("/api/account", p.cookie))).toMatchObject({ deck: "astro_marseille", deckOffered: false });
  });
});

describe("guests", () => {
  it("always draw the Astro deck and can't choose one", async () => {
    await offer(true);
    const start = await post("/api/draw/start", { spread: "one", timeZone: "Asia/Singapore" });
    expect(start.status).toBe(200);
    const s = await json(start);
    expect(s.decks[0].size).toBe(78);
    expect(await sessionDeck(s.sessionId)).toBe("astro");
    expect((await json(await get("/api/today"))).deck).toBe("astro");
    expect((await put("/api/account/deck", { deck: "astro_marseille" })).status).toBe(401);
  });
});

describe("the deck choice", () => {
  it("is offered only while the switch is on, and takes only Astro's draw decks", async () => {
    const p = await person();
    await offer(false);
    expect(await json(await get("/api/account", p.cookie))).toMatchObject({ deck: "astro", deckOffered: false });
    const off = await put("/api/account/deck", { deck: "astro_marseille" }, p.cookie);
    expect(off.status).toBe(409);
    expect((await json(off)).error).toBe("deck_off");
    expect((await admin<{ deck: string }[]>`select deck from "user" where id = ${p.uid}`)[0]!.deck).toBe("astro");

    await offer(true);
    for (const deck of ["medieval_feathers", "tarot", "", null]) expect((await put("/api/account/deck", { deck }, p.cookie)).status).toBe(400);
    expect((await put("/api/account/deck", { deck: "astro_marseille" }, p.cookie)).status).toBe(200);
    expect(await json(await get("/api/account", p.cookie))).toMatchObject({ deck: "astro_marseille", deckOffered: true });
    expect((await json(await get("/api/today", p.cookie))).deck).toBe("astro_marseille");
    expect((await put("/api/account/deck", { deck: "astro" }, p.cookie)).status).toBe(200);
    expect((await json(await get("/api/today", p.cookie))).deck).toBe("astro");
  });
});

describe("paid readings", () => {
  const paid = (id: string, session: string, amount: number) => markPaid(http, async () => {}, id, { id: session, amount_total: amount, currency: "sgd", payment_intent: "pi_x" }, NOW, "live");
  const drawOf = async (id: string) => (await admin<{ draw_session_id: string }[]>`select draw_session_id from paid_reading where id = ${id}`)[0]!.draw_session_id;

  it("an AI reading paid with Astro Marseille chosen shuffles 80, or 24 and 56", async () => {
    await seedPaidSetup();
    await offer(true);
    const p = await chosen("astro_marseille");
    const one = await awaitingReading(p.uid, { spread: "one", amount: 400 });
    expect(await paid(one.id, one.session, 400)).toBe("picking");
    const oneDraw = await drawOf(one.id);
    expect(await sessionDeck(oneDraw)).toBe("astro_marseille");
    expect(await sizes(oneDraw)).toEqual([["single", 80]]);
    const three = await awaitingReading(p.uid, { spread: "three", amount: 700 });
    expect(await paid(three.id, three.session, 700)).toBe("picking");
    const threeDraw = await drawOf(three.id);
    expect(await sessionDeck(threeDraw)).toBe("astro_marseille");
    expect(await sizes(threeDraw)).toEqual([["majors", 24], ["minors", 56]]);
    // Picked through the paid reading's own route, on its own deck.
    expect((await post(`/api/ask/${one.id}/pick`, { stage: "single", positions: [79] }, p.cookie)).status).toBe(200);
  });

  it("an AI reading paid while the switch is off uses the Astro deck", async () => {
    await seedPaidSetup();
    await offer(false);
    const p = await chosen("astro_marseille");
    const r = await awaitingReading(p.uid, { spread: "three", amount: 700 });
    expect(await paid(r.id, r.session, 700)).toBe("picking");
    expect(await sessionDeck(await drawOf(r.id))).toBe("astro");
    expect(await sizes(await drawOf(r.id))).toEqual([["majors", 22], ["minors", 56]]);
  });

  it("a reader's reading stays on the Astro deck, whoever picks the cards", async () => {
    await seedReaderSetup();
    await offer(true);
    const luna = await readerWithProfile(person);
    await admin`insert into guideline_acceptance (user_id, version) values (${luna.uid}, 0)`;

    // The person picks: sealed when paid.
    const p = await chosen("astro_marseille");
    const mine = await awaitingReading(p.uid, { spread: "three", amount: 3500, kind: "reader", pickedBy: "person", chosen: luna.uid });
    expect(await paid(mine.id, mine.session, 3500)).toBe("picking");
    expect(await sessionDeck(await drawOf(mine.id))).toBe("astro");
    expect(await sizes(await drawOf(mine.id))).toEqual([["majors", 22], ["minors", 56]]);

    // The reader picks from Astro's sealed deck for the person.
    const q = await chosen("astro_marseille");
    const [held] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, reader_id, deadline_at, hold_until)
      values (${q.uid}, 'reader', 'three', 'What now?', 'sgd', 3500, 'reader_picking', 'live', 'Asia/Singapore', '2027-02-05', 'reader', ${luna.uid}, ${new Date(clock + 48 * 3_600_000)}, ${new Date(clock + 24 * 3_600_000)}) returning id`;
    await readerPickSealed(http, luna.uid, held!.id, "majors", [0, 1, 2], NOW);
    const sid = await drawOf(held!.id);
    expect(await sessionDeck(sid)).toBe("astro");
    expect(await sizes(sid)).toEqual([["majors", 22], ["minors", 56]]);
  });
});

describe("AI readings", () => {
  /** A one-card draw of `justice` on the given deck. */
  async function oneCard(deck: "astro" | "astro_marseille" | "medieval_feathers", orientation = "upright") {
    const p = await person();
    const [s] = await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, source, deck, completed_at)
      values (${p.uid}, 'one', '2027-02-05', 'Asia/Singapore', 'complete', ${deck === "medieval_feathers" ? "own" : "paid"}, ${deck === "medieval_feathers" ? "own_deck" : "sealed"}, ${deck}, now()) returning id`;
    await admin`insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks) values (${s!.id}, 'single', ${["justice", "the-fool"]}, ${[orientation, "upright"]}, 'x', ${"0".repeat(32)}, ${[0]})`;
    return s!.id;
  }

  it("an Astro Marseille draw gets the Marseille meaning, the French title, and no Medieval Feathers line", async () => {
    const [c] = await drawnCards(http, await oneCard("astro_marseille"), "one");
    expect(c!.meaning.startsWith(marseilleMeaning("justice").upright.summary.replace(/[.!?]$/, ""))).toBe(true);
    expect(c!.meaning).not.toBe(getMeaning("justice").upright.summary);
    expect(c!.alias).toBe("La Justice");
    expect(c!.fromDeck).toBeUndefined();
  });

  it("uses the published marseille. override", async () => {
    await admin`insert into text_version (kind, locale, snapshot, published_by) values ('meanings', 'en', ${admin.json({ "marseille.justice.upright.summary": "OWNER MARSEILLE JUSTICE" })}, null)`;
    const sid = await oneCard("astro_marseille");
    expect((await drawnCards(http, sid, "one"))[0]!.meaning.startsWith("OWNER MARSEILLE JUSTICE.")).toBe(true);
    // The unprefixed Astro key is not applied to Marseille, and the Marseille one is not applied to Astro.
    expect((await drawnCards(http, await oneCard("astro"), "one"))[0]!.meaning.startsWith("OWNER MARSEILLE JUSTICE")).toBe(false);
    await admin`delete from text_version where kind = 'meanings'`;
  });

  it("a Medieval Feathers draw gets the Marseille meaning and keeps its deck line", async () => {
    const [c] = await drawnCards(http, await oneCard("medieval_feathers"), "one");
    expect(c!.meaning.startsWith(marseilleMeaning("justice").upright.summary.replace(/[.!?]$/, ""))).toBe(true);
    expect(c!.alias).toBe("La Justice");
    expect(c!.fromDeck).toBe("medieval_feathers");
  });

  it("an Astro draw is unchanged", async () => {
    const [c] = await drawnCards(http, await oneCard("astro"), "one");
    expect(c!.meaning.startsWith(getMeaning("justice").upright.summary.replace(/[.!?]$/, ""))).toBe(true);
    expect(c!.alias).toBeUndefined();
    expect(c!.fromDeck).toBeUndefined();
  });
});
