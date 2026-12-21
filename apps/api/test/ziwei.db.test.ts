import { readFileSync } from "node:fs";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ZiweiChart } from "@astro/ziwei";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env as baseEnv, freshIp, http, person, tcp } from "./helpers";

// Zi Wei Dou Shu Part B: saving, reading and deleting a person's own birth details and chart.
const golden = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: Record<string, unknown> }[];
const chart = golden[0]!.chart; // 16 Aug 1992, 未 hour, female: the mockup chart
const birth = { date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 870 }, city: 1880252, calcAs: "female" };
const KEY = "0123456789abcdef".repeat(4);
const env = { ...baseEnv, ZIWEI_DATA_KEY: KEY };

let clock = Date.parse("2026-12-09T08:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const call = (method: string, path: string, cookie: string, body?: unknown, e: Record<string, string> = env) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "sec-fetch-site": "same-origin", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const save = (cookie: string, b: unknown = { birth, chart }) => call("PUT", "/api/ziwei/me", cookie, b);
const setOn = (on: boolean) => admin`insert into app_setting (key, value) values ('ziwei_enabled', ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const HOUR = 3_600_000;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await setOn(true);
});
afterAll(closeAll);

describe("Zi Wei chart", () => {
  it("saves sealed, reads back for the person only, and never stores the details in the clear", async () => {
    const p = await person();
    expect(await json(await call("GET", "/api/ziwei/me", p.cookie))).toEqual({ profile: null, nextChangeAt: null });
    const res = await save(p.cookie);
    expect(res.status).toBe(200);
    const got = await json(await call("GET", "/api/ziwei/me", p.cookie));
    expect(got.profile).toEqual({ birth, chart });
    expect(got.nextChangeAt).toBeNull();
    expect(got.firstName).toBeNull(); // no name on the account

    // The detailed chart shows the first word of the account's name, read fresh, never sealed with the chart.
    await admin`update "user" set name = ${"  Mei Lin Tan "} where id = ${p.uid}`;
    expect((await json(await call("GET", "/api/ziwei/me", p.cookie))).firstName).toBe("Mei");
    await admin`update "user" set name = ${"陈美玲"} where id = ${p.uid}`;
    expect((await json(await call("GET", "/api/ziwei/me", p.cookie))).firstName).toBe("陈美玲");

    const [row] = await admin`select sealed, engine from ziwei_profile where user_id = ${p.uid}`;
    const raw = Buffer.from(row!.sealed as Uint8Array).toString("latin1");
    expect(raw).not.toContain("1992");
    expect(raw).not.toContain("female");
    expect(row!.engine).toBe("iztro@2.5.8 lny/next-day-zi/leap-15/sun-time/ref-1");

    // Another person's copy of the sealed bytes doesn't open under their id.
    const q = await person();
    await admin`insert into ziwei_profile (user_id, sealed, engine) values (${q.uid}, ${row!.sealed as Uint8Array}, 'x')`;
    expect((await call("GET", "/api/ziwei/me", q.cookie)).status).toBe(500);
  });

  it("refuses forged or mismatched charts and unknown cities", async () => {
    const p = await person();
    const bad = async (b: unknown, code = "invalid_chart") => {
      const res = await save(p.cookie, b);
      expect(res.status).toBe(400);
      expect((await json(res)).error).toBe(code);
    };
    await bad({ birth, chart: { ...chart, palaces: [...(chart.palaces as unknown[]), (chart.palaces as unknown[])[0]] } });
    await bad({ birth, chart: { ...chart, extra: 1 } });
    await bad({ birth: { ...birth, calcAs: "male" }, chart });
    await bad({ birth: { ...birth, date: { calendar: "solar", date: "1990-01-01" } }, chart });
    await bad({ birth: { ...birth, city: 1 }, chart }, "invalid_input");
    await bad({ birth: { ...birth, name: "Ann" }, chart }, "invalid_input");
    await bad({ birth: { ...birth, time: { kind: "period", hour: 13 } }, chart }, "invalid_input");
  });

  it("allows changes for a day, then one per 30 days, and deleting doesn't reset that", async () => {
    const p = await person();
    const start = clock;
    expect((await save(p.cookie)).status).toBe(200);
    clock = start + 23 * HOUR;
    expect((await save(p.cookie)).status).toBe(200); // still inside the first day
    clock = start + 25 * HOUR;
    const limited = await save(p.cookie);
    expect(limited.status).toBe(409);
    expect((await json(limited)).nextChangeAt).toBe(new Date(start + 23 * HOUR + 30 * 24 * HOUR).toISOString());

    expect((await call("DELETE", "/api/ziwei/me", p.cookie, {})).status).toBe(200);
    expect((await json(await call("GET", "/api/ziwei/me", p.cookie))).profile).toBeNull();
    const [row] = await admin`select sealed, engine from ziwei_profile where user_id = ${p.uid}`;
    expect(row).toEqual({ sealed: null, engine: null });
    expect((await save(p.cookie)).status).toBe(409);

    clock = start + 23 * HOUR + 30 * 24 * HOUR;
    expect((await save(p.cookie)).status).toBe(200);
    clock = start;
  });

  it("is closed while switched off or without the key, and the session says whether to show the tab", async () => {
    const p = await person();
    const noKey: Record<string, string> = { ...env };
    delete noKey.ZIWEI_DATA_KEY;
    expect((await call("GET", "/api/ziwei/me", p.cookie, undefined, noKey)).status).toBe(503);
    expect((await json(await call("GET", "/api/session", p.cookie))).features).toEqual({ ziwei: true, numbers: false });
    expect((await json(await call("GET", "/api/session", p.cookie, undefined, noKey))).features).toEqual({ ziwei: false, numbers: false });
    await setOn(false);
    try {
      expect((await call("GET", "/api/ziwei/me", p.cookie)).status).toBe(404);
      expect((await save(p.cookie)).status).toBe(404);
      // Deleting still works with the switch off.
      expect((await call("DELETE", "/api/ziwei/me", p.cookie, {})).status).toBe(200);
    } finally {
      await setOn(true);
    }
    expect((await call("GET", "/api/ziwei/me", "")).status).toBe(401);
    expect((await call("PUT", "/api/ziwei/me", "", { birth, chart })).status).toBe(401);
  });

  it("brings a chart saved under older rules up to date once, without counting it as a change", async () => {
    // A 辛-year chart as Astro saved it before 21 Dec 2026: 天魁 in 午, 天钺 in 寅, older brightness.
    const old = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/saved-before-ref1.json", import.meta.url), "utf8"))[1] as { date: string; hour: number; calcAs: string; chart: ZiweiChart };
    const oldBirth = { date: { calendar: "solar", date: old.date }, time: { kind: "period", hour: old.hour }, city: 1880252, calcAs: old.calcAs };
    const p = await person();
    expect((await save(p.cookie, { birth: oldBirth, chart: old.chart })).status).toBe(200); // older rules are still accepted
    const [before] = await admin`select engine, saved_at, changed_at, change_count from ziwei_profile where user_id = ${p.uid}`;
    expect(before!.engine).toBe("iztro@2.5.8 lny/next-day-zi/leap-15/sun-time");

    const first = await json(await call("GET", "/api/ziwei/me", p.cookie));
    expect(first.profile.chart.rules).toBe("lny/next-day-zi/leap-15/sun-time/ref-1");
    const where = (star: string) => (first.profile.chart as ZiweiChart).palaces.find((x) => x.aux.some((s) => s.star === star))?.branch;
    expect([where("tian_kui"), where("tian_yue")]).toEqual(["yin", "wu"]);
    expect(first.chartUpdated.moved.sort()).toEqual(["tian_kui", "tian_yue"]);

    const [after] = await admin`select engine, saved_at, changed_at, change_count from ziwei_profile where user_id = ${p.uid}`;
    expect(after!.engine).toBe("iztro@2.5.8 lny/next-day-zi/leap-15/sun-time/ref-1");
    expect([after!.saved_at, after!.changed_at, after!.change_count]).toEqual([before!.saved_at, before!.changed_at, before!.change_count]);

    const second = await json(await call("GET", "/api/ziwei/me", p.cookie));
    expect(second.chartUpdated).toBeNull();
    expect(second.profile).toEqual(first.profile);
  });

  it("puts the details and chart in Download my data", async () => {
    const p = await person();
    expect(await json(await call("GET", "/api/export?part=ziwei", p.cookie))).toEqual({ rows: [], next: null });
    await save(p.cookie);
    const page = await json(await call("GET", "/api/export?part=ziwei", p.cookie));
    expect(page.rows).toEqual([{ birth, chart, firstSaved: "2026-12-09", lastChanged: "2026-12-09" }]);
  });

  it("goes when the account goes", async () => {
    const p = await person();
    await save(p.cookie);
    await admin`delete from "user" where id = ${p.uid}`;
    expect(await admin`select 1 from ziwei_profile where user_id = ${p.uid}`).toHaveLength(0);
  });
});
