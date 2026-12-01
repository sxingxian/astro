import { verifyCommitment } from "@astro/draw";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";

// Plan 5 Part 4b: seasonal spreads. Lunar New Year 2027 is open 5–20 Feb in each person's own time zone.
let clock = Date.parse("2027-02-04T16:30:00Z"); // 00:30 on 5 Feb in Singapore; still 4 Feb in Los Angeles
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const send = async (path: string, body: unknown, cookie = "") => {
  const res = await app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, env, run.ctx);
  await run.settle();
  return res;
};
const get = (path: string, cookie = "") => app.request(path, { headers: { cookie } }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const body = async (res: Response) => (await res.json()) as any;
const keys = async (cookie: string, query = "") => (await body(await get(`/api/today${query}`, cookie))).seasons.map((s: { key: string }) => s.key);
const setting = (key: string, value: boolean) => admin`insert into app_setting (key, value) values (${key}, ${String(value)}::text::jsonb) on conflict (key) do update set value = excluded.value`;

/** Starts and finishes a seasonal spread, returning its id. */
async function draw(cookie: string, key: string, count: number) {
  const started = await body(await send("/api/season/start", { key }, cookie));
  const res = await send("/api/draw/pick", { sessionId: started.sessionId, stage: "single", positions: Array.from({ length: count }, (_, i) => i * 5) }, cookie);
  expect(res.status).toBe(200);
  return started.sessionId as string;
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("seasonal spreads", () => {
  it("opens on each person's own local day", async () => {
    const sg = await person();
    const la = await person();
    await admin`update "user" set time_zone = 'America/Los_Angeles' where id = ${la.uid}`;
    expect(await keys(sg.cookie)).toEqual(["lny-2027"]);
    expect(await keys(la.cookie)).toEqual([]);
    expect((await send("/api/season/start", { key: "lny-2027" }, la.cookie)).status).toBe(409);
    expect(await keys("", "?tz=Asia/Singapore")).toEqual(["lny-2027"]);
    expect(await keys("", "?tz=America/Los_Angeles")).toEqual([]);
  });

  it("draws four cards from one sealed deck of 78, once per season, and verifies", async () => {
    const p = await person();
    const started = await body(await send("/api/season/start", { key: "lny-2027" }, p.cookie));
    expect(started).toMatchObject({ spread: "season", season: "lny-2027", status: "picking" });
    expect(started.decks).toHaveLength(1);
    expect(started.decks[0]).toMatchObject({ stage: "single", size: 78, picks: [] });
    // Starting again before picking returns the same deck.
    expect((await body(await send("/api/season/start", { key: "lny-2027" }, p.cookie))).sessionId).toBe(started.sessionId);
    const three = await send("/api/draw/pick", { sessionId: started.sessionId, stage: "single", positions: [1, 2, 3] }, p.cookie);
    expect(three.status).toBe(400);
    const four = await body(await send("/api/draw/pick", { sessionId: started.sessionId, stage: "single", positions: [4, 9, 30, 77] }, p.cookie));
    expect(four.status).toBe("complete");
    expect(four.cards).toHaveLength(4);

    const again = await send("/api/season/start", { key: "lny-2027" }, p.cookie);
    expect(again.status).toBe(409);
    expect(await body(again)).toMatchObject({ error: "daily_limit", sessionId: started.sessionId });
    const today = await body(await get("/api/today", p.cookie));
    expect(today.seasons).toEqual([{ kind: "lny", key: "lny-2027", closes: "2027-02-20", sessionId: started.sessionId, status: "complete" }]);

    const view = await body(await get(`/api/season/${started.sessionId}`, p.cookie));
    expect(view.reading.kind).toBe("season");
    const [deck] = view.reading.reveal;
    expect(await verifyCommitment(deck.order, deck.orientations, deck.salt, started.decks[0].fingerprint)).toBe(true);

    const journal = await body(await get("/api/journal", p.cookie));
    expect(journal.items[0]).toMatchObject({ id: started.sessionId, spread: "season", season: { key: "lny-2027", aiCount: 0 } });
    expect(journal.items[0].cards).toHaveLength(4);
  });

  it("keeps the season used after the spread is deleted", async () => {
    const p = await person();
    const id = await draw(p.cookie, "lny-2027", 4);
    expect((await send(`/api/reading/${id}/delete`, {}, p.cookie)).status).toBe(200);
    expect(await keys(p.cookie)).toEqual([]);
    expect((await send("/api/season/start", { key: "lny-2027" }, p.cookie)).status).toBe(409);
    expect((await get(`/api/season/${id}`, p.cookie)).status).toBe(404);
  });

  it("refuses closed, unknown and switched-off seasons, and guests", async () => {
    const p = await person();
    for (const key of ["mid-autumn-2027", "lny-2028", "easter-2027", "birthday-2027"]) expect((await send("/api/season/start", { key }, p.cookie)).status).toBe(409);
    expect((await send("/api/season/start", { key: "lny-2027" })).status).toBe(401);
    await setting("season_lny", false);
    expect(await keys(p.cookie)).toEqual([]);
    expect(await keys("", "?tz=Asia/Singapore")).toEqual([]);
    expect((await send("/api/season/start", { key: "lny-2027" }, p.cookie)).status).toBe(409);
    await setting("season_lny", true);
  });

  it("opens the birthday spread for a week from the birthday, and lets the birthday change once every 300 days", async () => {
    const p = await person();
    expect((await body(await get("/api/today", p.cookie))).addBirthday).toBe(true);
    expect((await send("/api/account/birthday", { birthday: "02-31" }, p.cookie)).status).toBe(400);
    expect((await send("/api/account/birthday", { birthday: "02-03" }, p.cookie)).status).toBe(200);
    expect(await keys(p.cookie)).toEqual(["lny-2027", "birthday-2027"]); // 5 Feb: day 3 of the week from 3 Feb
    expect((await body(await get("/api/today", p.cookie))).addBirthday).toBe(false);
    expect((await body(await get("/api/account", p.cookie))).user.birthday).toBe("02-03");
    await draw(p.cookie, "birthday-2027", 3);
    clock += 2 * 86_400_000; // 7 Feb

    const moved = await send("/api/account/birthday", { birthday: "02-05" }, p.cookie);
    expect(moved.status).toBe(429);
    expect((await body(moved)).nextChange).toBe(new Date(clock - 2 * 86_400_000 + 300 * 86_400_000).toISOString());
    expect((await send("/api/account/birthday", { birthday: "02-03" }, p.cookie)).status).toBe(200); // the same day is fine
    await admin`update "user" set birthday_set_at = birthday_set_at - interval '301 days' where id = ${p.uid}`;
    expect((await send("/api/account/birthday", { birthday: "02-05" }, p.cookie)).status).toBe(200);
    // Moving the birthday never gives a second spread for the same year: Today links to the one drawn.
    const birthday = (await body(await get("/api/today", p.cookie))).seasons.find((s: { kind: string }) => s.kind === "birthday");
    expect(birthday).toMatchObject({ key: "birthday-2027", status: "complete", closes: "2027-02-11" });
  });
});
