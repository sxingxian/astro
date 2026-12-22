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
    expect(body).toEqual({ version: "v1", date: "2026-12-09", numberOfTheDay: full.numberOfTheDay, personalDay: 5, freePick: { fourDigit: full.fourDigit[4]!.value, set: { main: full.sets[4]!.main, extra: full.sets[4]!.extra }, marks: { fourDigit: 0, set: 0 } } });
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
    expect(page.rows).toEqual([{ ...details, firstSaved: "2026-12-09", lastChanged: "2026-12-09", days: [], marks: [], records: [] }]);
  });

  it("goes when the account goes, and the portal's role can't read it", async () => {
    const p = await person();
    await save(p.cookie);
    await admin`delete from "user" where id = ${p.uid}`;
    expect(await admin`select 1 from numbers_profile where user_id = ${p.uid}`).toHaveLength(0);
    const [grant] = await admin`select has_table_privilege('astro_admin', 'numbers_profile', 'select') as can, has_table_privilege('astro_admin', 'number_day', 'select') as days, has_table_privilege('astro_admin', 'numbers_taste', 'select') as taste`;
    expect(grant).toEqual({ can: false, days: false, taste: false });
  });
});

describe("Feels right / Not for me", () => {
  const mark = (cookie: string, format: string, rank: number, vote: number) => call("POST", "/api/numbers/mark", cookie, { format, rank, vote });
  const giveAPass = (uid: string) =>
    admin`insert into daily_pass (user_id, days, status, currency, amount_minor, stripe_mode, time_zone, starts_on, ends_on, paid_at) values (${uid}, 30, 'paid', 'sgd', 900, 'live', 'Asia/Singapore', '2026-12-01', '2026-12-30', now())`;
  const tasteRow = async (uid: string) => (await admin`select sealed from numbers_taste where user_id = ${uid}`)[0];

  it("lets a free account mark only the free pick, after seeing it, and takes a mark back", async () => {
    const p = await person();
    await save(p.cookie);
    expect((await mark(p.cookie, "four", 5, 1)).status).toBe(409); // today not opened yet
    await call("GET", "/api/numbers/today", p.cookie);
    expect((await mark(p.cookie, "four", 1, 1)).status).toBe(402); // #1–#4 need a pass
    const res = await mark(p.cookie, "four", 5, 1);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ ok: true, freeMarks: { fourDigit: 1, set: 0 } });
    expect((await mark(p.cookie, "sets", 5, -1)).status).toBe(200);
    expect((await json(await call("GET", "/api/numbers/today", p.cookie))).freePick.marks).toEqual({ fourDigit: 1, set: -1 });
    expect((await json(await call("GET", "/api/numbers/me", p.cookie))).taste).toBe(true);
    // Taken back: with no marks left the row goes.
    await mark(p.cookie, "four", 5, 0);
    await mark(p.cookie, "sets", 5, 0);
    expect(await tasteRow(p.uid)).toBeUndefined();
    for (const b of [{ format: "four", rank: 6, vote: 1 }, { format: "four", rank: 0, vote: 1 }, { format: "x", rank: 1, vote: 1 }, { format: "four", rank: 1, vote: 2 }, { format: "four", rank: 1, vote: 1, digits: [9] }])
      expect((await call("POST", "/api/numbers/mark", p.cookie, b)).status).toBe(400);
    expect((await call("POST", "/api/numbers/mark", "", { format: "four", rank: 5, vote: 1 })).status).toBe(401);
  });

  it("leaves today's lists alone and shapes tomorrow's, saying why", async () => {
    const p = await person();
    await save(p.cookie);
    await giveAPass(p.uid);
    const today = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    expect(today.marks).toEqual({ four: {}, sets: {} });
    const pick = today.fourDigit[0].value as string;
    expect((await mark(p.cookie, "four", 1, 1)).status).toBe(200);
    expect((await mark(p.cookie, "four", 2, -1)).status).toBe(200);
    const again = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    expect(again.fourDigit).toEqual(today.fourDigit); // today's kept day doesn't move
    expect(again.marks).toEqual({ four: { 1: 1, 2: -1 }, sets: {} });

    // The sealed row holds no plain dates or numbers.
    const raw = Buffer.from((await tasteRow(p.uid))!.sealed as Uint8Array).toString("latin1");
    expect(raw).not.toContain("2026");
    expect(raw).not.toContain(pick);

    clock = Date.parse("2026-12-10T08:00:00Z");
    try {
      const next = await json(await call("GET", "/api/numbers/today/full", p.cookie));
      expect(next.marks).toEqual({ four: {}, sets: {} });
      const taste = Array(10).fill(0);
      for (const d of new Set(pick.split("").map(Number))) taste[d] += 1;
      for (const d of new Set((today.fourDigit[1].value as string).split("").map(Number))) taste[d] -= 1;
      const want = await personalNumbers({ userId: p.uid, profile: details as never, today: "2026-12-10", key: SEED, taste: taste.some(Boolean) ? taste : undefined });
      expect(next.fourDigit).toEqual(want.fourDigit);
      const reasons = next.digits.flatMap((d: { why: [string, number][] }) => d.why.filter(([r]) => r === "taste"));
      expect(reasons.length).toBeGreaterThan(0);
    } finally {
      clock = Date.parse("2026-12-09T08:00:00Z");
    }
  });

  it("drops today's marks when the details change, all of them on reset or turning off, and exports them", async () => {
    const p = await person();
    await save(p.cookie);
    await call("GET", "/api/numbers/today", p.cookie);
    await mark(p.cookie, "four", 5, 1);
    const page = await json(await call("GET", "/api/export?part=numbers", p.cookie));
    expect(page.rows[0].marks).toEqual([expect.objectContaining({ date: "2026-12-09", list: "4-digit", rank: 5, mark: "feels right" })]);
    expect(page.rows[0].marks[0].digits.length).toBeGreaterThan(0);

    expect((await save(p.cookie, { ...details, sounds: false, understood: true })).status).toBe(200); // free change on day one
    expect(await tasteRow(p.uid)).toBeUndefined();

    await call("GET", "/api/numbers/today", p.cookie);
    await mark(p.cookie, "four", 5, 1);
    expect((await call("DELETE", "/api/numbers/taste", p.cookie, {})).status).toBe(200);
    expect(await tasteRow(p.uid)).toBeUndefined();
    expect((await json(await call("GET", "/api/numbers/me", p.cookie))).taste).toBe(false);

    await mark(p.cookie, "four", 5, 1);
    expect(await tasteRow(p.uid)).toBeDefined();
    expect((await call("DELETE", "/api/numbers/me", p.cookie, {})).status).toBe(200);
    expect(await tasteRow(p.uid)).toBeUndefined();
  });

  it("can't be opened under another person's id", async () => {
    const p = await person();
    await save(p.cookie);
    await call("GET", "/api/numbers/today", p.cookie);
    await mark(p.cookie, "four", 5, 1);
    const q = await person();
    await save(q.cookie);
    await admin`insert into numbers_taste (user_id, sealed) values (${q.uid}, ${(await tasteRow(p.uid))!.sealed as Uint8Array})`;
    expect((await call("GET", "/api/numbers/me", q.cookie)).status).toBe(500);
  });
});

describe("pattern numbers: daily record, learning and weekly counts", () => {
  // On 2 Jan 2027 this birth date's 12-digit triangle, 9686, ranks first (a whole-number bonus of 2 by default).
  const JAN2 = Date.parse("2027-01-02T04:00:00Z");
  const weeks = () => admin`select week_start::text as week, method, shown, yes, no from numbers_method_week order by method`;

  it("keeps a sealed record of the day, counts the method that reached the top 5, and learns from a mark", async () => {
    await admin`delete from numbers_method_week`;
    const p = await person();
    await save(p.cookie);
    clock = JAN2;
    try {
      const full = await json(await call("GET", "/api/numbers/today", p.cookie));
      expect(full.date).toBe("2027-01-02");
      // A record, sealed: no plain numbers in it.
      const [row] = await admin`select sealed from numbers_record where user_id = ${p.uid} and local_date = '2027-01-02'`;
      expect(row).toBeDefined();
      expect(Buffer.from(row!.sealed as Uint8Array).toString("latin1")).not.toContain("9686");
      expect(await weeks()).toEqual([{ week: "2026-12-28", method: "triangle12", shown: 1, yes: 0, no: 0 }]);

      // The pass holder marks the 12-digit triangle (rank 1): the record, the counts and their learning follow; taking it back undoes it.
      await admin`insert into daily_pass (user_id, days, status, currency, amount_minor, stripe_mode, time_zone, starts_on, ends_on, paid_at) values (${p.uid}, 30, 'paid', 'sgd', 900, 'live', 'Asia/Singapore', '2026-12-20', '2027-01-18', now())`;
      const day = await json(await call("GET", "/api/numbers/today/full", p.cookie));
      const rank = day.fourDigit.findIndex((x: { value: string }) => x.value === "9686") + 1;
      expect(rank).toBeGreaterThan(0);
      expect(day.fourDigit[rank - 1].pattern).toBe(2);
      expect(JSON.stringify(day)).not.toMatch(/triangle|heart|mirror|complement/); // no workings in what the app gets
      await call("POST", "/api/numbers/mark", p.cookie, { format: "four", rank, vote: -1 });
      await call("POST", "/api/numbers/mark", p.cookie, { format: "four", rank, vote: 1 });
      expect(await weeks()).toEqual([{ week: "2026-12-28", method: "triangle12", shown: 1, yes: 1, no: 0 }]);
      const records = (await json(await call("GET", "/api/export?part=numbers", p.cookie))).rows[0].records;
      expect(records).toEqual([{ date: "2027-01-02", triangle12: "9686", mirror: "5756", complement: "9798", triangleHeart: "2437", top: { triangle12: rank }, marks: { triangle12: 1 } }]);

      // Next day: the mark counts for its digits (taste) and the 12-digit triangle has learnt +1 for this person.
      clock = JAN2 + 86_400_000;
      const next = await json(await call("GET", "/api/numbers/today/full", p.cookie));
      const want = await personalNumbers({ userId: p.uid, profile: details as never, today: "2027-01-03", key: SEED, taste: tasteOf("9686"), learn: { triangle12: 1 } });
      expect(next.fourDigit).toEqual(want.fourDigit);
    } finally {
      clock = Date.parse("2026-12-09T08:00:00Z");
    }
  });

  it("drops the day's record when the details change, all of them on turning off; the portal sees counts only", async () => {
    const p = await person();
    await save(p.cookie);
    await call("GET", "/api/numbers/today", p.cookie);
    expect((await admin`select count(*)::int as n from numbers_record where user_id = ${p.uid}`)[0]!.n).toBe(1);
    await save(p.cookie, { ...details, sounds: false, understood: true });
    expect((await admin`select count(*)::int as n from numbers_record where user_id = ${p.uid}`)[0]!.n).toBe(0);
    await call("GET", "/api/numbers/today", p.cookie);
    await call("DELETE", "/api/numbers/me", p.cookie, {});
    expect((await admin`select count(*)::int as n from numbers_record where user_id = ${p.uid}`)[0]!.n).toBe(0);
    const [g] = await admin`select has_table_privilege('astro_admin', 'numbers_record', 'select') as record, has_table_privilege('astro_admin', 'numbers_method_week', 'select') as weeks, has_table_privilege('astro_admin', 'numbers_method_week', 'insert') as write`;
    expect(g).toEqual({ record: false, weeks: true, write: false });
  });
});

/** Net marks per digit for one "Feels right" on a 4-digit number (as tasteFor works them out). */
function tasteOf(value: string): number[] {
  const t = Array(10).fill(0);
  for (const d of new Set(value.split("").map(Number))) t[d] += 1;
  return t;
}
