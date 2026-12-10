import { resetAndMigrate } from "@astro/db/testing";
import { personalNumbers } from "@astro/numbers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env as baseEnv, freshIp, http, person, tcp } from "./helpers";

// Numbers Part A: a person's own details (sealed), and the free number of the day, which is all the free view shows.
const KEY = "fedcba9876543210".repeat(4);
const SEED = "numbers-test-seed-0123456789abcdef";
const env = { ...baseEnv, NUMBERS_DATA_KEY: KEY, NUMBERS_SEED_KEY: SEED };
const details = { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true };

let clock = Date.parse("2026-12-09T08:00:00Z"); // 16:00 on 9 Dec in Singapore
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const call = (method: string, path: string, cookie: string, body?: unknown, e: Record<string, string> = env) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "sec-fetch-site": "same-origin", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const save = (cookie: string, b: unknown = { ...details, understood: true }) => call("PUT", "/api/numbers/me", cookie, b);
const setOn = (on: boolean) => admin`insert into app_setting (key, value) values ('numbers_enabled', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const HOUR = 3_600_000;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await setOn(true);
});
afterAll(closeAll);

describe("Numbers details", () => {
  it("saves sealed, reads back for the person only, and never stores the details in the clear", async () => {
    const p = await person();
    expect(await json(await call("GET", "/api/numbers/me", p.cookie))).toEqual({ profile: null, nextChangeAt: null });
    expect((await save(p.cookie)).status).toBe(200);
    const got = await json(await call("GET", "/api/numbers/me", p.cookie));
    expect(got.profile).toEqual(details);

    const [row] = await admin`select sealed from numbers_profile where user_id = ${p.uid}`;
    const raw = Buffer.from(row!.sealed as Uint8Array).toString("latin1");
    expect(raw).not.toContain("1990");
    expect(raw).not.toContain("male");

    // Another person's copy of the sealed bytes doesn't open under their id.
    const q = await person();
    await admin`insert into numbers_profile (user_id, sealed) values (${q.uid}, ${row!.sealed as Uint8Array})`;
    expect((await call("GET", "/api/numbers/me", q.cookie)).status).toBe(500);
  });

  it("refuses anything but the fields it knows, a future or impossible birth date, and a missing tick", async () => {
    const p = await person();
    const bad = async (b: unknown) => {
      const res = await save(p.cookie, b);
      expect(res.status).toBe(400);
      expect((await json(res)).error).toBe("invalid_input");
    };
    const ok = { ...details, understood: true };
    await bad({ ...ok, name: "John" }); // the name never travels; only its number does
    await bad({ ...ok, understood: false });
    await bad({ ...ok, birth: "1990-02-30" });
    await bad({ ...ok, birth: "1899-12-31" });
    await bad({ ...ok, birth: "2026-12-10" }); // tomorrow in Singapore
    await bad({ ...ok, expression: 10 });
    await bad({ ...ok, calculateAs: "other" });
    await bad({ ...ok, sounds: "yes" });
    expect((await save(p.cookie, { ...ok, expression: 11 })).status).toBe(200);
  });

  it("allows changes for a day, then one per 30 days, and turning off doesn't reset that", async () => {
    const p = await person();
    const start = clock;
    expect((await save(p.cookie)).status).toBe(200);
    clock = start + 23 * HOUR;
    expect((await save(p.cookie)).status).toBe(200);
    clock = start + 25 * HOUR;
    const limited = await save(p.cookie);
    expect(limited.status).toBe(409);
    expect((await json(limited)).nextChangeAt).toBe(new Date(start + 23 * HOUR + 30 * 24 * HOUR).toISOString());

    expect((await call("DELETE", "/api/numbers/me", p.cookie, {})).status).toBe(200);
    expect((await json(await call("GET", "/api/numbers/me", p.cookie))).profile).toBeNull();
    const [row] = await admin`select sealed from numbers_profile where user_id = ${p.uid}`;
    expect(row!.sealed).toBeNull();
    expect((await save(p.cookie)).status).toBe(409);

    clock = start + 23 * HOUR + 30 * 24 * HOUR;
    expect((await save(p.cookie)).status).toBe(200);
    clock = start;
  });
});

describe("the free number of the day", () => {
  it("shows the number of the day and the #5 of each list, nothing else, worked out for the person's own day", async () => {
    const p = await person();
    expect((await call("GET", "/api/numbers/today", p.cookie)).status).toBe(404); // no details yet
    await save(p.cookie);
    const res = await call("GET", "/api/numbers/today", p.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await json(res);
    expect(Object.keys(body).sort()).toEqual(["date", "freePick", "numberOfTheDay", "personalDay", "version"]);
    const full = await personalNumbers({ userId: p.uid, profile: details as never, today: "2026-12-09", key: SEED });
    // Free (owner, 10 Dec): the #5 four-digit number and the #5 set of 6 + extra; the pass keeps #1–#4 and the reasons.
    expect(body).toEqual({ version: "v1", date: "2026-12-09", numberOfTheDay: full.numberOfTheDay, personalDay: 5, freePick: { fourDigit: full.fourDigit[4]!.value, set: { main: full.sets[4]!.main, extra: full.sets[4]!.extra } } });
    expect(body.numberOfTheDay).toBe(5); // the spec's worked example: Personal Day 5
    // No other pick, score or core number leaks into the free answer.
    const text = JSON.stringify(body);
    for (const word of ["resonance", "sets", "digits", "lifePath", "kua", "week", "why", full.fourDigit[0]!.value]) expect(text).not.toContain(word);
    // The day is kept (sealed), so a second look reads it back.
    expect(await json(await call("GET", "/api/numbers/today", p.cookie))).toEqual(body);
  });

  it("moves to the next day at the person's own midnight", async () => {
    const p = await person();
    await save(p.cookie);
    clock = Date.parse("2026-12-09T16:30:00Z"); // 00:30 on 10 Dec in Singapore
    try {
      expect((await json(await call("GET", "/api/numbers/today", p.cookie))).date).toBe("2026-12-10");
    } finally {
      clock = Date.parse("2026-12-09T08:00:00Z");
    }
  });
});

describe("switch, keys and data", () => {
  it("is closed while switched off or without both keys, and the session says whether to show the tab", async () => {
    const p = await person();
    await save(p.cookie);
    const noSeed: Record<string, string> = { ...env };
    delete noSeed.NUMBERS_SEED_KEY;
    const noKey: Record<string, string> = { ...env };
    delete noKey.NUMBERS_DATA_KEY;
    expect((await call("GET", "/api/numbers/today", p.cookie, undefined, noSeed)).status).toBe(503);
    expect((await call("GET", "/api/numbers/me", p.cookie, undefined, noKey)).status).toBe(503);
    expect((await call("GET", "/api/numbers/me", p.cookie, undefined, { ...env, NUMBERS_SEED_KEY: "too-short" })).status).toBe(503);
    expect((await json(await call("GET", "/api/session", p.cookie))).features).toEqual({ ziwei: false, numbers: true });
    expect((await json(await call("GET", "/api/session", p.cookie, undefined, noSeed))).features).toEqual({ ziwei: false, numbers: false });
    await setOn(false);
    try {
      expect((await call("GET", "/api/numbers/me", p.cookie)).status).toBe(404);
      expect((await call("GET", "/api/numbers/today", p.cookie)).status).toBe(404);
      expect((await save(p.cookie)).status).toBe(404);
      // Turning your own off still works with the switch off (and without the seed key).
      expect((await call("DELETE", "/api/numbers/me", p.cookie, {}, noSeed)).status).toBe(200);
    } finally {
      await setOn(true);
    }
    expect((await call("GET", "/api/numbers/me", "")).status).toBe(401);
    expect((await call("GET", "/api/numbers/today", "")).status).toBe(401);
    expect((await call("PUT", "/api/numbers/me", "", { ...details, understood: true })).status).toBe(401);
  });

  it("puts the details in Download my data", async () => {
    const p = await person();
    expect(await json(await call("GET", "/api/export?part=numbers", p.cookie))).toEqual({ rows: [], next: null });
    await save(p.cookie);
    const page = await json(await call("GET", "/api/export?part=numbers", p.cookie));
    expect(page.rows).toEqual([{ ...details, firstSaved: "2026-12-09", lastChanged: "2026-12-09", days: [] }]);
  });

  it("goes when the account goes, and the portal's role can't read it", async () => {
    const p = await person();
    await save(p.cookie);
    await admin`delete from "user" where id = ${p.uid}`;
    expect(await admin`select 1 from numbers_profile where user_id = ${p.uid}`).toHaveLength(0);
    const [grant] = await admin`select has_table_privilege('astro_admin', 'numbers_profile', 'select') as can, has_table_privilege('astro_admin', 'number_day', 'select') as days`;
    expect(grant).toEqual({ can: false, days: false });
  });
});
