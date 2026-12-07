import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { majors, minors } from "@astro/cards";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person, tcp } from "./helpers";
import { DRAFT, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, PASS, seedPaidSetup, stripeSignature } from "./paid-fixtures";

let NOW = Date.parse("2026-11-29T02:00:00Z"); // 10:00 in Singapore; each request a minute later, so "newest" is clear
let stripe = fakeStripe();
let queue = fakeQueue();
const app = () => createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), fetch: stripe.fetch, now: () => NOW });
function call(path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  NOW += 60_000;
  return app().request(
    path,
    {
      method: init.method ?? "GET",
      headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    },
    paidEnv(queue)
  );
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;

const M = majors.map((c) => c.id);
const m = minors.map((c) => c.id);
const pairs = [M[7]!, m[7]!, M[9]!, m[20]!, M[8]!, m[33]!].map((card, i) => ({ card, reversed: i === 4 }));
const logDraw = async (cookie: string) => (await json(await call("/api/own", { method: "POST", cookie, body: { spread: "three", positions: pairs, question: "What should I focus on?" } }))).id as string;
const checkout = (cookie: string, id: string, question = "What should I focus on?") => call(`/api/own/${id}/checkout`, { method: "POST", cookie, body: { question } });
const ownReading = (uid: string, drawId: string, status: string) =>
  admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id)
    values (${uid}, 'ai', 'three', 'q', 'sgd', 700, ${status}, 'Asia/Singapore', '2026-11-29', ${drawId})`;

/** Pays a checkout through the real webhook, as Stripe would. */
async function pay(readingId: string) {
  const [r] = await admin<{ stripe_session_id: string; amount_minor: number }[]>`select stripe_session_id, amount_minor from paid_reading where id = ${readingId}`;
  const payload = JSON.stringify({ id: `evt_${readingId}`, type: "checkout.session.completed", data: { object: { id: r!.stripe_session_id, payment_status: "paid", amount_total: r!.amount_minor, currency: "sgd", payment_intent: `pi_${readingId}`, metadata: { reading_id: readingId } } } });
  await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload, Math.floor(NOW / 1000)) }, body: payload }, paidEnv(queue));
}
const newest = async (uid: string) => (await admin<{ id: string; status: string; draw_session_id: string | null }[]>`select id, status, draw_session_id from paid_reading where user_id = ${uid} order by created_at desc limit 1`)[0]!;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  await seedPaidSetup();
});
afterAll(closeAll);

describe("AI readings of an own-deck draw", () => {
  it("pays for one and writes it straight away with those cards, telling the writer they came from the person's own deck", async () => {
    const p = await person();
    const drawId = await logDraw(p.cookie);
    const res = await checkout(p.cookie, drawId);
    expect(res.status).toBe(200);
    expect((await json(res)).url).toContain("/pay/");
    const r = await newest(p.uid);
    expect(r).toMatchObject({ status: "awaiting_payment", draw_session_id: drawId });
    await pay(r.id);
    expect(await newest(p.uid)).toMatchObject({ status: "writing", draw_session_id: drawId });
    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    const deps: PipelineDeps = { db: http, fetch: ai.fetch, now: () => new Date(), masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway", send: async (x) => void queue.sent.push(x), sendMany: async (xs) => void queue.sent.push(...xs), mail: async () => {}, appUrl: env.APP_URL, stripeFor: () => null };
    for (let i = 0; i < 10 && queue.sent.length; i++) await runStep(deps, queue.sent.shift() as StepMessage);
    expect((await newest(p.uid)).status).toBe("ready");
    const writer = ai.bodies.find((b) => b.path.includes("/anthropic/"))!.body;
    expect(writer).toContain("from their own physical deck");
    expect(writer).toContain("The Chariot");
    const view = await json(await call(`/api/ask/${r.id}`, { cookie: p.cookie }));
    expect(view.drawSource).toBe("own_deck");
  });

  it("allows more than one reading of the same draw, listed on the draw", async () => {
    const p = await person();
    const drawId = await logDraw(p.cookie);
    for (const q of ["First question?", "Second question?", "Third question?"]) {
      await checkout(p.cookie, drawId, q);
      await pay((await newest(p.uid)).id);
    }
    const view = await json(await call(`/api/own/${drawId}`, { cookie: p.cookie }));
    expect(view.aiReadings.map((a: { question: string }) => a.question)).toEqual(["Third question?", "Second question?", "First question?"]);
  });

  it("stops at 10 a day, doesn't count refunds, and leaves Ask's own limit alone", async () => {
    const p = await person();
    const drawId = await logDraw(p.cookie);
    for (let i = 0; i < 10; i++) await ownReading(p.uid, drawId, i === 0 ? "refunded" : "ready");
    expect((await checkout(p.cookie, drawId)).status).toBe(200); // 9 count
    const [waiting] = await admin<{ id: string }[]>`select id from paid_reading where user_id = ${p.uid} and status = 'awaiting_payment'`;
    await pay(waiting!.id);
    const over = await checkout(p.cookie, drawId);
    expect(over.status).toBe(422);
    expect((await json(over)).error).toBe("limit");
    const options = await json(await call("/api/ask/options", { cookie: p.cookie }));
    expect(options).toMatchObject({ state: "open", limit: 5 });
  });

  it("refuses someone else's draw, a daily draw, and an unknown id", async () => {
    const owner = await person();
    const other = await person();
    const drawId = await logDraw(owner.cookie);
    expect((await checkout(other.cookie, drawId)).status).toBe(404);
    const [daily] = await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, completed_at) values (${owner.uid}, 'one', '2026-11-29', 'Asia/Singapore', 'complete', 'daily', now()) returning id`;
    expect((await checkout(owner.cookie, daily!.id)).status).toBe(404);
    expect((await checkout(owner.cookie, crypto.randomUUID())).status).toBe(404);
  });

  it("sells a general reading with no question, and leaving Stripe returns to the draw (7 Dec)", async () => {
    const p = await person();
    const options = await json(await call("/api/own/options", { cookie: p.cookie }));
    expect(options).toMatchObject({ state: "open", limit: 10, currency: "sgd" });
    expect(options.prices.three).toBeGreaterThan(0);
    expect((await call("/api/own/options")).status).toBe(401);
    const drawId = await logDraw(p.cookie);
    for (const body of [{ question: "" }, {}]) {
      const res = await call(`/api/own/${drawId}/checkout`, { method: "POST", cookie: p.cookie, body });
      expect(res.status).toBe(200);
    }
    const [row] = await admin<{ question: string }[]>`select question from paid_reading where user_id = ${p.uid} and status = 'awaiting_payment'`;
    expect(row!.question).toBe("");
    const created = stripe.calls.filter((c) => c.method === "POST" && c.path === "/v1/checkout/sessions");
    expect(created.at(-1)!.body.get("cancel_url")).toBe(`${env.APP_URL}/own/${drawId}`);
    expect((await checkout(p.cookie, drawId, "x".repeat(281))).status).toBe(400);
  });

  it("reuses an open checkout only for the same draw and question, and closes one for another draw first", async () => {
    const p = await person();
    const a = await logDraw(p.cookie);
    const b = await logDraw(p.cookie);
    const first = (await json(await checkout(p.cookie, a))).url;
    expect((await json(await checkout(p.cookie, a))).url).toBe(first);
    const second = (await json(await checkout(p.cookie, b))).url;
    expect(second).not.toBe(first);
    expect(stripe.calls.some((c) => c.path === `/v1/checkout/sessions/${stripe.sessionId(1)}/expire`)).toBe(true);
    expect(await newest(p.uid)).toMatchObject({ draw_session_id: b, status: "awaiting_payment" });
  });
});
