import { majors, minors } from "@astro/cards";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";

let clock = Date.parse("2026-11-30T04:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const send = async (path: string, body: unknown, cookie: string) => {
  const res = await app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, env, run.ctx);
  await run.settle();
  return res;
};
const get = (path: string, cookie: string) => app.request(path, { headers: { cookie } }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const body = async (res: Response) => (await res.json()) as any;

const M = majors.map((c) => c.id);
const m = minors.map((c) => c.id);
const pairs = [M[7]!, m[7]!, M[9]!, m[20]!, M[8]!, m[33]!].map((card, i) => ({ card, reversed: i === 4 }));
const log = (cookie: string, extra: Record<string, unknown> = {}) => send("/api/own", { spread: "three", positions: pairs, question: "What should I focus on?", ...extra }, cookie);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("logging a draw from your own deck", () => {
  it("logs a three-pair draw and reads it back with its cards, question and note", async () => {
    const p = await person();
    const res = await log(p.cookie, { note: "Slow down before January." });
    expect(res.status).toBe(200);
    const { id } = await body(res);
    const view = await body(await get(`/api/own/${id}`, p.cookie));
    expect(view.reading.status).toBe("complete");
    expect(view.reading.reveal.map((d: { order: string[] }) => d.order)).toEqual([[M[7], M[9], M[8]], [m[7], m[20], m[33]]]);
    expect(view.question).toBe("What should I focus on?");
    expect(view.note).toBe("Slow down before January.");
    expect(view.aiReadings).toEqual([]);
  });

  it("logs a Medieval Feathers draw with an extra trump, and remembers the deck for the next log", async () => {
    const p = await person();
    const positions = pairs.map((x, i) => (i === 2 ? { ...x, card: "la-foundre" } : x));
    const res = await send("/api/own", { spread: "three", deck: "medieval_feathers", positions }, p.cookie);
    expect(res.status).toBe(200);
    const { id } = await body(res);
    const view = await body(await get(`/api/own/${id}`, p.cookie));
    expect(view.reading.deck).toBe("medieval_feathers");
    expect(view.reading.reveal[0].order).toEqual([M[7], "la-foundre", M[8]]);
    expect((await admin<{ log_deck: string }[]>`select log_deck from "user" where id = ${p.uid}`)[0]!.log_deck).toBe("medieval_feathers");
    expect((await body(await get("/api/log-deck", p.cookie))).deck).toBe("medieval_feathers");
    // Read back: the Journal tags it, and Patterns counts it with Astro's cards (Justice is Justice in either deck).
    expect((await body(await get("/api/journal", p.cookie))).items.find((x: { id: string }) => x.id === id).physicalDeck).toBe("medieval_feathers");
    const patterns = await body(await get("/api/patterns?range=all", p.cookie));
    expect(patterns).toMatchObject({ readings: 1, cards: 6, medievalFeathers: 1, majorShare: 50 });
  });

  it("refuses an extra from Astro's deck, and a deck it doesn't know", async () => {
    const p = await person();
    const positions = pairs.map((x, i) => (i === 0 ? { ...x, card: "le-consultant" } : x));
    const astro = await send("/api/own", { spread: "three", positions }, p.cookie);
    expect(astro.status).toBe(422);
    expect((await body(astro)).error).toBe("bad_cards");
    expect((await send("/api/own", { spread: "three", deck: "thoth", positions: pairs }, p.cookie)).status).toBe(400);
    expect((await admin<{ log_deck: string }[]>`select log_deck from "user" where id = ${p.uid}`)[0]!.log_deck).toBe("astro");
  });

  it("refuses wrong cards", async () => {
    const p = await person();
    const bad = [pairs.map((x, i) => (i === 0 ? { ...x, card: m[1] } : x)), pairs.map((x, i) => (i === 2 ? { ...x, card: M[7] } : x)), pairs.map((x, i) => (i === 1 ? { ...x, card: "nope" } : x)), [...pairs, pairs[0]]];
    for (const positions of bad) {
      const res = await send("/api/own", { spread: "three", positions }, p.cookie);
      expect(res.status).toBe(422);
      expect((await body(res)).error).toBe("bad_cards");
    }
  });

  it("refuses a question over 280 characters or with hidden characters", async () => {
    const p = await person();
    for (const question of ["x".repeat(281), "Will it‮ work?"]) {
      const res = await log(p.cookie, { question });
      expect(res.status).toBe(422);
      expect((await body(res)).error).toBe("bad_question");
    }
  });

  it("stops at 20 a day, counted by the person's own day", async () => {
    const p = await person();
    clock = Date.parse("2026-11-30T15:59:00Z"); // 23:59 in Singapore
    for (let i = 0; i < 20; i++) expect((await log(p.cookie)).status).toBe(200);
    const over = await log(p.cookie);
    expect(over.status).toBe(429);
    expect((await body(over)).error).toBe("own_limit");
    clock = Date.parse("2026-11-30T16:01:00Z"); // 00:01 the next day in Singapore
    expect((await log(p.cookie)).status).toBe(200);
    clock = Date.parse("2026-11-30T04:00:00Z");
  });

  it("leaves the free daily draw untouched", async () => {
    const p = await person();
    await log(p.cookie);
    const today = await body(await get("/api/today", p.cookie));
    expect(today.one ?? today.today ?? today).not.toHaveProperty("status", "complete");
    const started = await send("/api/draw/start", { spread: "one" }, p.cookie);
    expect(started.status).toBe(200);
  });

  it("hides another person's draw", async () => {
    const owner = await person();
    const other = await person();
    const { id } = await body(await log(owner.cookie));
    expect((await get(`/api/own/${id}`, other.cookie)).status).toBe(404);
    expect((await send(`/api/own/${id}/delete`, {}, other.cookie)).status).toBe(404);
  });

  it("deletes a draw with no reading, and refuses one with a reading in progress or a checkout open", async () => {
    const p = await person();
    const { id: free } = await body(await log(p.cookie));
    expect((await send(`/api/own/${free}/delete`, {}, p.cookie)).status).toBe(200);
    expect((await get(`/api/own/${free}`, p.cookie)).status).toBe(404);
    for (const status of ["writing", "awaiting_payment"]) {
      const { id } = await body(await log(p.cookie));
      await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
        values (${p.uid}, 'ai', 'three', 'q', 'sgd', 900, ${status}, 'Asia/Singapore', '2026-11-30', ${id})`;
      const res = await send(`/api/own/${id}/delete`, {}, p.cookie);
      expect(res.status).toBe(409);
      expect((await body(res)).error).toBe("in_use");
    }
    const { id: refunded } = await body(await log(p.cookie));
    await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
      values (${p.uid}, 'ai', 'three', 'q', 'sgd', 900, 'refunded', 'Asia/Singapore', '2026-11-30', ${refunded})`;
    expect((await send(`/api/own/${refunded}/delete`, {}, p.cookie)).status).toBe(200);
  });

  it("saves notes through the reading note route", async () => {
    const p = await person();
    const { id } = await body(await log(p.cookie));
    expect((await send(`/api/reading/${id}/note`, { body: "The Hermit again." }, p.cookie)).status).toBe(200);
    expect((await body(await get(`/api/own/${id}`, p.cookie))).note).toBe("The Hermit again.");
  });
});

describe("own-deck draws in the Journal and Patterns", () => {
  it("lists a draw once, even with several AI readings, and filters by own deck and paid", async () => {
    const p = await person();
    const { id } = await body(await log(p.cookie));
    let list = await body(await get("/api/journal", p.cookie));
    expect(list.items.filter((i: { id: string }) => i.id === id)).toEqual([expect.objectContaining({ id, own: { question: "What should I focus on?", aiCount: 0 } })]);
    for (const status of ["ready", "writing", "refunded"])
      await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
        values (${p.uid}, 'ai', 'three', 'q', 'sgd', 900, ${status}, 'Asia/Singapore', '2026-11-30', ${id})`;
    list = await body(await get("/api/journal", p.cookie));
    expect(list.items.filter((i: { id: string }) => i.id === id)).toEqual([expect.objectContaining({ own: { question: "What should I focus on?", aiCount: 2 } })]);
    const own = await body(await get("/api/journal?filter=own", p.cookie));
    expect(own.items.map((i: { id: string }) => i.id)).toEqual([id]);
    const paid = await body(await get("/api/journal?filter=paid", p.cookie));
    expect(paid.items.map((i: { id: string }) => i.id)).toContain(id);
  });

  it("counts an own-deck draw's cards in Patterns, unless it's private", async () => {
    const p = await person();
    const { id } = await body(await log(p.cookie));
    const pat = await body(await get("/api/patterns?range=all", p.cookie));
    expect(pat).toMatchObject({ readings: 1, cards: 6, reversed: { count: 1, of: 6 } });
    await send(`/api/reading/${id}/private`, { value: true }, p.cookie);
    const hidden = await body(await get("/api/patterns?range=all", p.cookie));
    expect(hidden).toMatchObject({ readings: 0, cards: 0 });
  });
});
