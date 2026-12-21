import { readFileSync } from "node:fs";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env as baseEnv, freshIp, http, person, tcp } from "./helpers";

// Zi Wei Part 6: charts kept for other people, with permission. Sealed, the owner's only, limited, exportable.
const golden = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: Record<string, unknown> }[];
const chart = golden[0]!.chart; // 16 Aug 1992, 未 hour, female
const birth = { date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 870 }, city: 1880252, calcAs: "female" };
const KEY = "0123456789abcdef".repeat(4);
const env = { ...baseEnv, ZIWEI_DATA_KEY: KEY };

let clock = Date.parse("2026-12-21T08:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "sec-fetch-site": "same-origin", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const mum = { label: "Mum 妈妈", relation: "parent", consent: true, birth, chart };
/** The same details without the tick: what an edit sends. */
const mumEdit = { label: mum.label, relation: mum.relation, birth, chart };
const add = (cookie: string, body: unknown = mum) => call("POST", "/api/ziwei/people", cookie, body);
const HOUR = 3_600_000;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await admin`insert into app_setting (key, value) values ('ziwei_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});
afterAll(closeAll);

describe("Zi Wei charts kept for other people", () => {
  it("needs the permission tick, seals the name apart from the chart, and shows them to the owner only", async () => {
    const p = await person();
    expect((await add(p.cookie, { ...mum, consent: false })).status).toBe(400);
    expect((await add(p.cookie, mumEdit)).status).toBe(400);
    expect((await add(p.cookie, { ...mum, label: "Mum\nDad" })).status).toBe(400);
    expect((await add(p.cookie, { ...mum, label: " " })).status).toBe(400);
    expect((await add(p.cookie, { ...mum, relation: "boss" })).status).toBe(400);
    expect((await add(p.cookie, { ...mum, chart: { ...chart, calcAs: "male" } })).status).toBe(400);

    const res = await add(p.cookie);
    expect(res.status).toBe(200);
    const { id } = await json(res);
    const got = (await json(await call("GET", "/api/ziwei/people", p.cookie))).people;
    expect(got).toEqual([{ id, label: "Mum 妈妈", relation: "parent", birth, chart, createdAt: new Date(clock).toISOString(), editableUntil: new Date(clock + 24 * HOUR).toISOString() }]);

    const [row] = await admin`select label, sealed, consent_at from ziwei_person where id = ${id}`;
    const chartBytes = Buffer.from(row!.sealed as Uint8Array).toString("latin1");
    const labelBytes = Buffer.from(row!.label as Uint8Array).toString("latin1");
    for (const secret of ["1992", "female", "Mum"]) expect(chartBytes).not.toContain(secret);
    expect(labelBytes).not.toContain("Mum");
    expect(row!.consent_at).toBeInstanceOf(Date);

    // Someone else sees none of it and can't change or delete it.
    const q = await person();
    expect((await json(await call("GET", "/api/ziwei/people", q.cookie))).people).toEqual([]);
    // An edit carries no tick (it was given when adding): sending one is refused.
    expect((await call("PUT", `/api/ziwei/people/${id}`, p.cookie, mum)).status).toBe(400);
    expect((await call("PUT", `/api/ziwei/people/${id}`, q.cookie, mumEdit)).status).toBe(404);
    expect((await call("DELETE", `/api/ziwei/people/${id}`, q.cookie, {})).status).toBe(404);
    expect((await call("DELETE", "/api/ziwei/people/not-a-uuid", p.cookie, {})).status).toBe(404);
    // A copy of the sealed bytes under another owner doesn't open.
    await admin`insert into ziwei_person (user_id, relation, label, sealed, engine, consent_at) values (${q.uid}, 'parent', ${row!.label as Uint8Array}, ${row!.sealed as Uint8Array}, 'x', now())`;
    expect((await call("GET", "/api/ziwei/people", q.cookie)).status).toBe(500);
    // Signed out: nothing.
    expect((await call("GET", "/api/ziwei/people", "")).status).toBe(401);
  });

  it("can be corrected for a day, then only deleted", async () => {
    const p = await person();
    const { id } = await json(await add(p.cookie));
    const edit = mumEdit;
    expect((await call("PUT", `/api/ziwei/people/${id}`, p.cookie, { ...edit, label: "Mother", relation: "parent" })).status).toBe(200);
    expect((await json(await call("GET", "/api/ziwei/people", p.cookie))).people[0].label).toBe("Mother");
    clock += 24 * HOUR + 1000;
    expect((await call("PUT", `/api/ziwei/people/${id}`, p.cookie, edit)).status).toBe(409);
    expect((await json(await call("GET", "/api/ziwei/people", p.cookie))).people[0].editableUntil).toBeNull();
    expect((await call("DELETE", `/api/ziwei/people/${id}`, p.cookie, {})).status).toBe(200);
    expect((await json(await call("GET", "/api/ziwei/people", p.cookie))).people).toEqual([]);
  });

  it("keeps at most 5, and at most 10 adds in 30 days, even after deleting", async () => {
    const p = await person();
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await add(p.cookie, { ...mum, label: `P${i}` });
      expect(res.status).toBe(200);
      ids.push((await json(res)).id);
    }
    expect((await json(await add(p.cookie))).error).toBe("people_full");
    // Delete and re-add: 5 more adds are allowed (10 in all), then no more.
    for (let i = 0; i < 5; i++) {
      expect((await call("DELETE", `/api/ziwei/people/${ids[i]}`, p.cookie, {})).status).toBe(200);
      expect((await add(p.cookie, { ...mum, label: `Q${i}` })).status).toBe(200);
    }
    expect((await call("DELETE", `/api/ziwei/people/${(await json(await call("GET", "/api/ziwei/people", p.cookie))).people[0].id}`, p.cookie, {})).status).toBe(200);
    const refused = await add(p.cookie);
    expect(refused.status).toBe(429);
    expect((await json(refused)).error).toBe("people_adds");
    // Adds older than 30 days no longer count, and are dropped from the log.
    await admin`update ziwei_person_add set at = now() - interval '31 days' where user_id = ${p.uid}`;
    expect((await add(p.cookie)).status).toBe(200);
    expect(Number((await admin`select count(*) from ziwei_person_add where user_id = ${p.uid}`)[0]!.count)).toBe(1);
  });

  it("goes into Download my data, and away with the account", async () => {
    const p = await person();
    await add(p.cookie);
    const rows = (await json(await call("GET", "/api/export?part=ziwei_people", p.cookie))).rows;
    expect(rows).toEqual([{ name: "Mum 妈妈", relation: "parent", birth, chart, added: new Date(clock).toISOString().slice(0, 10) }]);
    await admin`delete from "user" where id = ${p.uid}`;
    expect((await admin`select count(*) from ziwei_person where user_id = ${p.uid}`)[0]!.count).toBe("0");
    expect((await admin`select count(*) from ziwei_person_add where user_id = ${p.uid}`)[0]!.count).toBe("0");
  });
});
