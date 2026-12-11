import { resetAndMigrate } from "@astro/db/testing";
import { personalNumbers } from "@astro/numbers";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { verify, type Envelope } from "../src/partner";
import { readSession, signSession, TG_SESSION_S } from "../src/routes/tg";
import { admin, closeAll, dbUrl, env as baseEnv, freshIp, http, tcp } from "./helpers";

// Zi Wei and Numbers inside Telegram (routes/tg.ts): Metadosi says who the page is for; Numbers is worked out from
// the details sent with each request and nothing about the person's birth is stored.
const KEY = "ab".repeat(32);
const SEED = "numbers-test-seed-0123456789abcdef";
const PERSON = "7b2f8f8e-6a43-4c1e-9d9f-2c4b1a0e5f11";
const INIT = "query_id=AAH1&user=%7B%22id%22%3A42%7D&auth_date=1765400000&hash=" + "0".repeat(64);
const details = { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true, understood: true, timeZone: "Asia/Singapore" };

let clock = Date.parse("2026-12-09T08:00:00Z"); // 16:00 on 9 Dec in Singapore
let answer: unknown;
const calls: Envelope[] = [];
const METADOSI = {
  async call(e: unknown) {
    calls.push(e as Envelope);
    return answer;
  }
};
const env = { ...baseEnv, NUMBERS_DATA_KEY: "fedcba9876543210".repeat(4), NUMBERS_SEED_KEY: SEED, ZIWEI_DATA_KEY: "0123456789abcdef".repeat(4), PARTNER_METADOSI_KEY: KEY, METADOSI };
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const post = (path: string, body: unknown, headers: Record<string, string> = {}, e: Record<string, unknown> = env) =>
  app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), ...headers }, body: JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, on: boolean) => admin`insert into app_setting (key, value) values (${key}, ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const session = (feature = "numbers", bot = 2) => post("/api/tg/session", { bot, feature, initData: INIT });

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  await Promise.all([setting("telegram_partner_on", true), setting("numbers_enabled", true), setting("ziwei_enabled", true)]);
  answer = { ok: true, data: { person: PERSON, lang: "en" } };
  calls.length = 0;
});
afterAll(closeAll);

describe("session", () => {
  it("asks Metadosi, signed, with Telegram's launch data as it came, and gives a 30-minute token", async () => {
    const res = await session();
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.expiresAt).toBe(new Date(Math.floor(clock / 1000 + TG_SESSION_S) * 1000).toISOString());
    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe("verifyLaunch");
    expect(calls[0]!.args).toEqual({ bot: 2, feature: "numbers", initData: INIT });
    expect(await verify(KEY, calls[0]!, Date.now())).toBe(true);
    expect(await readSession(KEY, body.token, "numbers", clock)).toEqual({ person: PERSON, feature: "numbers", bot: 2, exp: Math.floor(clock / 1000) + TG_SESSION_S, passUntil: null });
    expect(body.pass).toBeNull();
    expect(body.prices).toEqual({ 14: null, 30: null });
  });

  it("is off while Telegram readings or the feature are off, without asking Metadosi", async () => {
    await setting("telegram_partner_on", false);
    expect((await session()).status).toBe(404);
    await setting("telegram_partner_on", true);
    await setting("ziwei_enabled", false);
    expect((await session("ziwei")).status).toBe(404);
    expect((await post("/api/tg/session", { bot: 2, feature: "numbers", initData: INIT }, {}, { ...env, NUMBERS_SEED_KEY: "short" })).status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("passes on Metadosi's no, and refuses bad input, other sites and a missing link", async () => {
    answer = { ok: false, error: "unauthorized" };
    expect((await session()).status).toBe(401);
    answer = { ok: false, error: "off" };
    expect((await session()).status).toBe(404);
    answer = { ok: true, data: { person: "not-a-uuid" } };
    expect((await session()).status).toBe(502);
    answer = "junk";
    expect((await session()).status).toBe(502);
    expect((await post("/api/tg/session", { bot: 2, feature: "tarot", initData: INIT })).status).toBe(400);
    expect((await post("/api/tg/session", { bot: 2, feature: "numbers", initData: "x".repeat(4097) })).status).toBe(400);
    expect((await post("/api/tg/session", { bot: 2, feature: "numbers", initData: INIT, extra: 1 })).status).toBe(400);
    expect((await post("/api/tg/session", { bot: 2, feature: "numbers", initData: INIT }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post("/api/tg/session", { bot: 2, feature: "numbers", initData: INIT }, {}, { ...env, METADOSI: undefined })).status).toBe(503);
  });
});

describe("tokens", () => {
  it("refuse tampering, another page, expiry and another key", async () => {
    const token = await signSession(KEY, { person: PERSON, feature: "numbers", bot: 2, exp: 2_000_000_000, passUntil: null });
    expect(await readSession(KEY, token, "numbers", clock)).not.toBeNull();
    expect(await readSession(KEY, token, "ziwei", clock)).toBeNull();
    expect(await readSession("cd".repeat(32), token, "numbers", clock)).toBeNull();
    expect(await readSession(KEY, token, "numbers", 2_000_000_000_000)).toBeNull();
    const [body, mac] = token.split(".");
    const other = Buffer.from(JSON.stringify({ p: PERSON, f: "numbers", b: 2, e: 2_100_000_000 })).toString("base64url");
    expect(await readSession(KEY, `${other}.${mac}`, "numbers", clock)).toBeNull();
    expect(await readSession(KEY, `${body}.${mac!.slice(0, -1)}A`, "numbers", clock)).toBeNull();
    expect(await readSession(KEY, undefined, "numbers", clock)).toBeNull();
  });
});

describe("Numbers for a Telegram person", () => {
  const today = async (body: unknown = details, token?: string, e: Record<string, unknown> = env) => {
    const t = token ?? (await json(await session())).token;
    return post("/api/tg/numbers/today", body, { authorization: `Bearer ${t}` }, e);
  };

  it("works out the free view from the details sent, as the app would for that partner id", async () => {
    const res = await today();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const got = await json(res);
    const profile: Record<string, unknown> = { ...details };
    delete profile.timeZone;
    delete profile.understood;
    const want = await personalNumbers({ userId: `metadosi:${PERSON}`, profile: profile as never, today: "2026-12-09", key: SEED });
    expect(got).toEqual({
      version: want.version, date: "2026-12-09", numberOfTheDay: want.numberOfTheDay, personalDay: want.core.personalDay,
      freePick: { fourDigit: want.fourDigit[4]!.value, set: { main: want.sets[4]!.main, extra: want.sets[4]!.extra } }
    });
    // Only the free view: no lists, reasons or core numbers.
    expect(Object.keys(got).sort()).toEqual(["date", "freePick", "numberOfTheDay", "personalDay", "version"]);
  });

  it("stores nothing about the person", async () => {
    await today();
    const rows = await admin`select (select count(*) from number_day) + (select count(*) from numbers_profile) as n`;
    expect(Number(rows[0]?.n)).toBe(0);
  });

  it("needs a live Numbers token, and the feature still on", async () => {
    expect((await post("/api/tg/numbers/today", details)).status).toBe(401);
    const zw = (await json(await session("ziwei"))).token;
    expect((await today(details, zw)).status).toBe(401);
    const token = (await json(await session())).token;
    clock += (TG_SESSION_S + 1) * 1000;
    expect((await today(details, token)).status).toBe(401);
    clock -= (TG_SESSION_S + 1) * 1000;
    await setting("numbers_enabled", false);
    expect((await today(details, token)).status).toBe(404);
  });

  it("refuses a future birth date, a missing tick, unknown fields and a bad time zone", async () => {
    const token = (await json(await session())).token;
    for (const bad of [{ ...details, birth: "2026-12-10" }, { ...details, understood: false }, { ...details, name: "x" }, { ...details, timeZone: "Mars/Base" }]) {
      expect((await today(bad, token)).status).toBe(400);
    }
  });
});

describe("Daily pass (Metadosi's, for Stars)", () => {
  const withPass = { ok: true, data: { person: PERSON, lang: "en", pass: { endsOn: "2026-12-22", daysLeft: 14 }, prices: { 14: 150, 30: 250 } } };

  it("comes back from the launch check and rides in the token, for the pass and its prices only", async () => {
    answer = withPass;
    const body = await json(await session());
    expect(body.pass).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
    expect(body.prices).toEqual({ 14: 150, 30: 250 });
    expect((await readSession(KEY, body.token, "numbers", clock))?.passUntil).toBe("2026-12-22");
    answer = { ok: true, data: { person: PERSON, pass: { endsOn: "22 Dec", daysLeft: 1 } } };
    expect((await session()).status).toBe(502);
    answer = { ok: true, data: { person: PERSON, prices: { 14: 0, 30: 250 } } };
    expect((await session()).status).toBe(502);
  });

  it("opens the whole of today's Numbers while it runs, and still stores nothing", async () => {
    answer = withPass;
    const token = (await json(await session())).token;
    const res = await post("/api/tg/numbers/today", details, { authorization: `Bearer ${token}` });
    const got = await json(res);
    expect(got.pass).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
    expect(got.fourDigit).toHaveLength(5);
    expect(got.core.lifePath).toBeTypeOf("number");
    const rows = await admin`select (select count(*) from number_day) + (select count(*) from numbers_profile) as n`;
    expect(Number(rows[0]?.n)).toBe(0);
    // After its last day: the free view again.
    clock += 14 * 86_400_000;
    const later = await json(await post("/api/tg/numbers/today", details, { authorization: `Bearer ${await signSession(KEY, { person: PERSON, feature: "numbers", bot: 2, exp: Math.floor(clock / 1000) + 60, passUntil: "2026-12-22" })}` }));
    clock -= 14 * 86_400_000;
    expect(later.freePick).toBeDefined();
    expect(later.fourDigit).toBeUndefined();
  });

  it("gives Zi Wei's daily lines only with a pass, by palace, with no chart sent", async () => {
    const day = (token: string, body: unknown = { timeZone: "Asia/Singapore", locale: "en" }) => post("/api/tg/ziwei/day", body, { authorization: `Bearer ${token}` });
    const none = (await json(await session("ziwei"))).token;
    expect((await day(none)).status).toBe(402);
    answer = withPass;
    const token = (await json(await session("ziwei"))).token;
    const res = await day(token);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(Object.keys(body.lines)).toHaveLength(12);
    expect(body.endsOn).toBe("2026-12-22");
    expect((await day(token, { timeZone: "Asia/Singapore", locale: "en", chart: {} })).status).toBe(400);
    const numbersToken = (await json(await session())).token;
    expect((await day(numbersToken)).status).toBe(401);
  });

  it("gets a Stars invoice link from Metadosi with the launch data again, and checks the link", async () => {
    const token = (await json(await session())).token;
    calls.length = 0;
    const invoice = (body: Record<string, unknown> = {}) => post("/api/tg/pass/invoice", { bot: 2, feature: "numbers", initData: INIT, days: 30, ...body }, { authorization: `Bearer ${token}` });
    answer = { ok: true, data: { link: "https://t.me/$AbC-123_x" } };
    const res = await invoice();
    expect(res.status).toBe(200);
    expect((await json(res)).link).toBe("https://t.me/$AbC-123_x");
    expect(calls[0]!.method).toBe("passInvoice");
    expect(calls[0]!.args).toEqual({ bot: 2, feature: "numbers", initData: INIT, days: 30 });
    expect(await verify(KEY, calls[0]!, Date.now())).toBe(true);
    answer = { ok: true, data: { link: "https://evil.example/pay" } };
    expect((await invoice()).status).toBe(502);
    answer = { ok: false, error: "not_for_sale" };
    expect((await invoice()).status).toBe(409);
    answer = { ok: false, error: "unauthorized" };
    expect((await invoice()).status).toBe(401);
    expect((await invoice({ days: 7 })).status).toBe(400);
    expect((await invoice({ bot: 3 })).status).toBe(401);
    expect((await post("/api/tg/pass/invoice", { bot: 2, feature: "numbers", initData: INIT, days: 30 })).status).toBe(401);
  });
});
