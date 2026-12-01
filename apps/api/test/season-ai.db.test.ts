// Plan 5 Part 4b: an AI reading of a seasonal spread, at the Three pairs price.
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person, tcp } from "./helpers";
import { DRAFT, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, PASS, seedPaidSetup, stripeSignature } from "./paid-fixtures";

let NOW = Date.parse("2027-02-06T02:00:00Z"); // Lunar New Year's Day, 10:00 in Singapore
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

const drawSeason = async (cookie: string) => {
  const started = await json(await call("/api/season/start", { method: "POST", cookie, body: { key: "lny-2027" } }));
  await call("/api/draw/pick", { method: "POST", cookie, body: { sessionId: started.sessionId, stage: "single", positions: [0, 1, 2, 3] } });
  return started.sessionId as string;
};
const checkout = (cookie: string, id: string, question = "What should I focus on this year?") => call(`/api/season/${id}/checkout`, { method: "POST", cookie, body: { question } });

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

describe("AI readings of a seasonal spread", () => {
  it("charges the Three pairs price and tells the writer the season and each card's position", async () => {
    const p = await person();
    const drawId = await drawSeason(p.cookie);
    const view = await json(await call(`/api/season/${drawId}`, { cookie: p.cookie }));
    expect(view.options.state).toBe("open");
    expect((await checkout(p.cookie, drawId)).status).toBe(200);
    const r = await newest(p.uid);
    const [row] = await admin<{ spread: string; amount_minor: number }[]>`select spread, amount_minor from paid_reading where id = ${r.id}`;
    expect(row!.spread).toBe("three");
    expect(row!.amount_minor).toBe(view.options.prices.three);
    await pay(r.id);
    expect(await newest(p.uid)).toMatchObject({ status: "writing", draw_session_id: drawId });
    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    const deps: PipelineDeps = { db: http, fetch: ai.fetch, now: () => new Date(), masterKey: MASTER, gatewayUrl: "http://127.0.0.1:8799/gateway", send: async (x) => void queue.sent.push(x), sendMany: async (xs) => void queue.sent.push(...xs), mail: async () => {}, appUrl: env.APP_URL, stripeFor: () => null };
    for (let i = 0; i < 10 && queue.sent.length; i++) await runStep(deps, queue.sent.shift() as StepMessage);
    expect((await newest(p.uid)).status).toBe("ready");
    const writer = ai.bodies.find((b) => b.path.includes("/anthropic/"))!.body;
    for (const label of ["Lunar New Year spread", "· Spring:", "· Summer:", "· Autumn:", "· Winter:"]) expect(writer).toContain(label);
    expect(writer).not.toContain("own physical deck");
    const listed = await json(await call(`/api/season/${drawId}`, { cookie: p.cookie }));
    expect(listed.aiReadings).toHaveLength(1);
    // The spread can't be deleted while it has an AI reading.
    expect((await call(`/api/reading/${drawId}/delete`, { method: "POST", cookie: p.cookie, body: {} })).status).toBe(404);
  });

  it("refuses someone else's spread and an unfinished one", async () => {
    const owner = await person();
    const other = await person();
    const drawId = await drawSeason(owner.cookie);
    expect((await checkout(other.cookie, drawId)).status).toBe(404);
    const fresh = await person();
    const started = await json(await call("/api/season/start", { method: "POST", cookie: fresh.cookie, body: { key: "lny-2027" } }));
    expect((await checkout(fresh.cookie, started.sessionId)).status).toBe(404);
  });
});
