import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { forgetPartnerOrders } from "@astro/app-core/paid/partner";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { castChart, timing } from "@astro/ziwei/engine";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { handlePartnerCall, sign, verify, type Envelope, type Method, type PartnerResult } from "../src/partner";
import { admin, closeAll, dbUrl, freshIp, http } from "./helpers";
import { DRAFT, fakeAi, fakeQueue, MASTER, paidEnv, PASS, seedPaidSetup } from "./paid-fixtures";

// Zi Wei AI readings for Stars in Telegram (Metadosi step 3): the page orders with the finished chart (routes/tg.ts),
// Metadosi makes the invoice, then says it's paid (partner payZiwei); the reading is written from the sealed chart.
const KEY = "ab".repeat(32);
const ZKEY = "0123456789abcdef".repeat(4);
const PERSON = "7b2f8f8e-6a43-4c1e-9d9f-2c4b1a0e5f11";
const SUBJECT = `metadosi:${PERSON}`;
const INIT = "query_id=AAH1&user=%7B%22id%22%3A42%7D&auth_date=1765400000&hash=" + "0".repeat(64);
const golden = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: Record<string, unknown> }[];
const chart = golden[0]!.chart;
const t = timing(castChart("1992-08-16", 7, "female"), "2026-12-09");
const sentTiming = { decade: t.decade, year: t.year };

let answer: unknown;
type Sent = Omit<Envelope, "method"> & { method: string };
const calls: Sent[] = [];
const METADOSI = {
  async call(e: unknown) {
    calls.push(e as Sent);
    const m = (e as Sent).method;
    return m === "verifyLaunch" ? { ok: true, data: { person: PERSON, lang: "en", readings: { decade: 150, year: 150, question: 120 } } } : answer;
  }
};
const queue = fakeQueue();
const env = paidEnv(queue, { ZIWEI_DATA_KEY: ZKEY, PARTNER_METADOSI_KEY: KEY, METADOSI });
const app = createApp({ db: () => http, txDb: () => ({ db: http, end: async () => {} }) as never, now: () => Date.parse("2026-12-09T08:00:00Z") });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), ...headers }, body: JSON.stringify(body) }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, on: boolean) => admin`insert into app_setting (key, value) values (${key}, ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
const tokenFor = async (feature = "ziwei") => (await json(await post("/api/tg/session", { bot: 2, feature, initData: INIT }))).token as string;
const order = (token: string, body: Record<string, unknown> = {}) =>
  post("/api/tg/ziwei/order", { bot: 2, initData: INIT, scope: "year", question: "", chart, timing: sentTiming, timeZone: "Asia/Singapore", locale: "en", ...body }, { authorization: `Bearer ${token}` });
const row = async (id: string) =>
  (await admin<{ status: string; step: string | null; service: string; ziwei_scope: string; question: string; currency: string; amount_minor: number; partner_subject: string; partner_charge: string | null; user_id: string | null; ziwei_sealed: Uint8Array; draft: unknown }[]>`
    select status, step, service, ziwei_scope, question, currency, amount_minor, partner_subject, partner_charge, user_id, ziwei_sealed, draft from paid_reading where id = ${id}`)[0];

let sent: StepMessage[] = [];
const told: string[] = [];
const send = async (m: StepMessage) => void sent.push(m);
async function call<T>(method: Method, args: Record<string, unknown>) {
  const base = { method, args, ts: Date.now(), nonce: randomUUID().replace(/-/g, "") };
  return (await handlePartnerCall({ db: http, key: KEY, now: () => Date.now(), send }, { ...base, sig: await sign(KEY, base) })) as PartnerResult<T>;
}
const pipe = (ai: ReturnType<typeof fakeAi>): PipelineDeps => ({
  db: http,
  fetch: ai.fetch,
  now: () => new Date(),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send,
  sendMany: async (ms) => void sent.push(...ms),
  mail: async () => {
    throw new Error("no email for a partner order");
  },
  appUrl: env.APP_URL,
  stripeFor: () => {
    throw new Error("no Stripe for a partner order");
  },
  tellPartner: async (id) => (told.push(id), true),
  ziweiKey: ZKEY
});
/** An order made from the page, with Metadosi's invoice answered: its id (from the signed call). */
async function ordered(scope = "year", question = ""): Promise<string> {
  answer = { ok: true, data: { link: "https://t.me/$ZwX9", stars: 150 } };
  calls.length = 0;
  const res = await order(await tokenFor(), { scope, question });
  expect(res.status).toBe(200);
  return calls.find((c) => c.method === "ziweiInvoice")!.args.orderId as string;
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await seedPaidSetup();
});
beforeEach(async () => {
  await Promise.all([setting("telegram_partner_on", true), setting("ziwei_enabled", true), setting("ziwei_ai_on_sale", true)]);
  sent = [];
  told.length = 0;
});
afterAll(closeAll);

describe("ordering from the Telegram page", () => {
  it("passes the session's readings prices on", async () => {
    expect((await json(await post("/api/tg/session", { bot: 2, feature: "ziwei", initData: INIT }))).readings).toEqual({ decade: 150, year: 150, question: 120 });
  });

  it("asks Metadosi for the invoice with the launch data again, then holds the sealed chart, waiting for the Stars", async () => {
    answer = { ok: true, data: { link: "https://t.me/$ZwX9", stars: 150 } };
    const token = await tokenFor();
    calls.length = 0;
    const res = await order(token);
    expect(res.status).toBe(200);
    expect((await json(res)).link).toBe("https://t.me/$ZwX9");
    const c = calls[0]!;
    expect(c.method).toBe("ziweiInvoice");
    expect(c.args).toEqual({ bot: 2, feature: "ziwei", initData: INIT, scope: "year", orderId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
    expect(await verify(KEY, c as Envelope, Date.now())).toBe(true);
    const r = (await row(c.args.orderId as string))!;
    expect(r).toMatchObject({ status: "awaiting_payment", service: "ziwei", ziwei_scope: "year", question: "", currency: "xtr", amount_minor: 150, partner_subject: SUBJECT, partner_charge: null, user_id: null });
    // Sealed: the chart's words aren't readable in the row.
    expect(Buffer.from(r.ziwei_sealed).toString("latin1")).not.toContain("tian_xiang");
  });

  it("refuses a crisis question, a bad chart, readings off, another page's token, and passes on Metadosi's no", async () => {
    const token = await tokenFor();
    answer = { ok: true, data: { link: "https://t.me/$ZwX9", stars: 120 } };
    calls.length = 0;
    expect((await order(token, { scope: "question", question: "I want to kill myself" })).status).toBe(422);
    expect((await order(token, { scope: "question", question: "  " })).status).toBe(422);
    expect((await order(token, { chart: { palaces: [] } })).status).toBe(400);
    expect((await order(token, { extra: 1 })).status).toBe(400);
    await setting("ziwei_ai_on_sale", false);
    expect((await order(token)).status).toBe(409);
    await setting("ziwei_ai_on_sale", true);
    expect(calls).toEqual([]); // none of these reached Metadosi
    expect((await order(await tokenFor("numbers"))).status).toBe(401);
    answer = { ok: false, error: "limit" };
    expect(await json(await order(token))).toEqual({ error: "limit" });
    answer = { ok: false, error: "not_for_sale" };
    expect((await order(token)).status).toBe(409);
    answer = { ok: true, data: { link: "https://evil.example/pay", stars: 150 } };
    expect((await order(token)).status).toBe(502);
    answer = { ok: true, data: { link: "https://t.me/$ZwX9", stars: 0 } };
    expect((await order(token)).status).toBe(502);
    // Nothing was kept for refused orders.
    expect((await admin<{ n: number }[]>`select count(*)::int as n from paid_reading where partner_subject = ${SUBJECT} and amount_minor = 120`)[0]!.n).toBe(0);
  });
});

describe("paid through the partner", () => {
  it("goes to writing once (idempotent on the charge), is written from the sealed chart, and the partner is told", async () => {
    const id = await ordered("question", "How can I settle into the new job?");
    const charge = `stxt_${randomUUID()}`;
    expect(await call("payZiwei", { person: PERSON, orderId: id, charge, stars: 150 })).toEqual({ ok: true, data: { orderId: id, status: "writing" } });
    expect(await call("payZiwei", { person: PERSON, orderId: id, charge, stars: 150 })).toEqual({ ok: true, data: { orderId: id, status: "writing" } });
    expect(sent).toHaveLength(1);
    expect(await row(id)).toMatchObject({ status: "writing", step: "write", partner_charge: charge, question: "How can I settle into the new job?" });

    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    for (let i = 0; i < 20 && sent.length; i++) await runStep(pipe(ai), sent.shift()!);
    expect((await row(id))!.status).toBe("ready");
    expect(told).toEqual([id]);
    const prompts = ai.bodies.map((b) => b.body).join("\n");
    expect(prompts).toContain("Tian Xiang (Minister)");
    for (const secret of ["1992-08-16", "Singapore", PERSON]) expect(prompts).not.toContain(secret);
    const status = await call<{ status: string; insight: { paragraphs: string[] } }>("insightStatus", { person: PERSON, orderId: id });
    expect(status.ok && status.data.status).toBe("ready");
    expect(status.ok && status.data.insight.paragraphs.length).toBeGreaterThan(0);

    // Forget keeps the payment record only: no question, no reading, and the sealed chart replaced.
    const before = Buffer.from((await row(id))!.ziwei_sealed);
    await forgetPartnerOrders(http, SUBJECT);
    const after = (await row(id))!;
    expect(after).toMatchObject({ question: "", draft: null, status: "ready", amount_minor: 150 });
    expect(Buffer.from(after.ziwei_sealed).equals(before)).toBe(false);
  });

  it("is refused for someone else's order, a wrong price, a used charge or an unknown order; accepted when paused", async () => {
    const id = await ordered();
    const other = randomUUID();
    expect(await call("payZiwei", { person: other, orderId: id, charge: "stxt_a", stars: 150 })).toEqual({ ok: false, error: "not_found" });
    expect(await call("payZiwei", { person: PERSON, orderId: id, charge: "stxt_b", stars: 1 })).toEqual({ ok: false, error: "not_found" });
    expect(await call("payZiwei", { person: PERSON, orderId: randomUUID(), charge: "stxt_c", stars: 150 })).toEqual({ ok: false, error: "not_found" });
    // Switched off after paying: still accepted, so the reading is written or refunded the usual way.
    await setting("telegram_partner_on", false);
    expect((await call("payZiwei", { person: PERSON, orderId: id, charge: "stxt_d", stars: 150 })).ok).toBe(true);
    const id2 = await ordered().catch(() => null); // the page is off now
    expect(id2).toBeNull();
    await setting("telegram_partner_on", true);
    const id3 = await ordered();
    expect(await call("payZiwei", { person: PERSON, orderId: id3, charge: "stxt_d", stars: 150 })).toEqual({ ok: false, error: "exists" });
    // An order that expired unpaid can still be paid (Telegram's invoice outlived it by a moment).
    await admin`update paid_reading set status = 'expired' where id = ${id3}`;
    expect((await call("payZiwei", { person: PERSON, orderId: id3, charge: "stxt_e", stars: 150 })).ok).toBe(true);
  });
});
