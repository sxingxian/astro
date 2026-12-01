import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { sweep } from "@astro/app-core/paid/sweep";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, DRAFT, FAIL, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, seedPaidSetup, stripeSignature, type Script } from "./paid-fixtures";

// "Challenge this reading" (Plan 5 Part 3): once per AI reading, written and checked like the reading.

let queue = fakeQueue();
let stripe = fakeStripe();
/** The fake AI, with checkers passing unless told otherwise. */
const ai = (s: Partial<Script>) => fakeAi({ writer: [], checker_1: [], checker_2: [], ...s });
const app = () => createApp({ db: () => http, fetch: stripe.fetch });

const setMode = (mode: string) => admin`insert into app_setting (key, value) values ('challenge_mode', ${JSON.stringify(mode)}::jsonb) on conflict (key) do update set value = excluded.value`;

function deps(ai: ReturnType<typeof fakeAi>, now = () => new Date()): PipelineDeps {
  return {
    db: http,
    fetch: ai.fetch,
    now,
    masterKey: MASTER,
    gatewayUrl: "http://127.0.0.1:8799/gateway",
    send: async (m) => void queue.sent.push(m),
    sendMany: async (ms) => void queue.sent.push(...ms),
    mail: async () => {},
    appUrl: env.APP_URL,
    stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: (i, init) => stripe.fetch(i, init) })
  };
}

async function drain(ai: ReturnType<typeof fakeAi>) {
  for (let i = 0; i < 20 && queue.sent.length; i++) {
    const m = queue.sent.shift()!;
    if ("step" in m) await runStep(deps(ai), m as StepMessage);
  }
}

/** A ready AI reading (paid through the real webhook, cards picked, written and checked). */
async function readyReading() {
  const p = await person();
  const r = await awaitingReading(p.uid);
  const e = paidEnv(queue);
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: 700, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { reading_id: r.id } } } });
  await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, e);
  const pick = (body: unknown) => app().request(`/api/ask/${r.id}/pick`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie: p.cookie }, body: JSON.stringify(body) }, e);
  await pick({ stage: "majors", positions: [0, 1, 2] });
  await pick({ stage: "minors", positions: [0, 1, 2] });
  await drain(ai({ writer: [{ text: DRAFT }] }));
  queue.sent.length = 0;
  return { id: r.id, cookie: p.cookie, email: `${p.uid}@example.com` };
}

const challenge = (id: string, cookie: string) =>
  app().request(`/api/ask/${id}/challenge`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: "{}" }, paidEnv(queue));
const view = async (id: string, cookie: string) => (await (await app().request(`/api/ask/${id}`, { headers: { cookie } }, paidEnv(queue))).json()) as { challenge: { offer: string | null; status: string | null; draft: { paragraphs: string[]; closing: string } | null; retryAt: string | null } | null };
const row = async (id: string) => (await admin<{ status: string; attempts: number; failed_at: Date | null }[]>`select status, attempts, failed_at from reading_challenge where paid_reading_id = ${id}`)[0];
const ANOTHER = JSON.stringify({ paragraphs: ["Another way: the Present could be a pause, not a block.", "The Past reads as rest.", "The Future asks for patience."], closing: "What would change if this were a pause?" });

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  stripe = fakeStripe();
  await seedPaidSetup();
  await setMode("free");
});
afterAll(closeAll);

describe("asking for a challenge", () => {
  it("offers a free challenge under a ready AI reading, queues it once, and refuses a second", async () => {
    const r = await readyReading();
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "free", status: null, draft: null });
    const [a, b] = await Promise.all([challenge(r.id, r.cookie), challenge(r.id, r.cookie)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(queue.sent.filter((m) => "step" in m)).toEqual([{ readingId: r.id, step: "write", tries: 0, challenge: true }]);
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, status: "writing" });
  });

  it("is only for the owner's ready AI readings", async () => {
    const r = await readyReading();
    const other = await person();
    expect((await challenge(r.id, other.cookie)).status).toBe(404);
    await admin`update paid_reading set kind = 'reader' where id = ${r.id}`;
    expect((await challenge(r.id, r.cookie)).status).toBe(404);
    expect((await view(r.id, r.cookie)).challenge).toBeNull();
  });

  it("offers nothing when the portal turns challenges off", async () => {
    const r = await readyReading();
    await setMode("off");
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, status: null });
    const res = await challenge(r.id, r.cookie);
    expect([res.status, ((await res.json()) as { error: string }).error]).toEqual([403, "off"]);
  });

  it("pauses when no AI services can write one", async () => {
    const r = await readyReading();
    await admin`update ai_service set enabled = false`;
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "paused" });
    expect((await challenge(r.id, r.cookie)).status).toBe(503);
  });
});

describe("writing a challenge", () => {
  it("writes and checks it with the question, the cards, Astro's meanings and the original reading, never who asked", async () => {
    const r = await readyReading();
    await challenge(r.id, r.cookie);
    const fake = ai({ writer: [{ text: ANOTHER }] });
    await drain(fake);
    expect((await row(r.id))!.status).toBe("ready");
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, status: "ready", draft: JSON.parse(ANOTHER) });
    const writer = fake.bodies.find((b) => b.path.includes("/anthropic/"))!.body;
    const original = (JSON.parse(DRAFT) as { paragraphs: string[] }).paragraphs[0]!;
    expect(writer).toContain("Question:");
    expect(writer).toContain("Astro's meaning");
    expect(writer).toContain(original);
    expect(writer).not.toContain(r.email);
    expect(fake.bodies.some((b) => b.path.includes("google-ai-studio") && b.body.includes(original))).toBe(true);
  });

  it("is written in its reading's language, not the asker's current one", async () => {
    const r = await readyReading();
    await admin`update paid_reading set locale = 'zh' where id = ${r.id}`;
    await challenge(r.id, r.cookie);
    const fake = ai({ writer: [{ text: ANOTHER }] });
    await drain(fake);
    const writer = fake.bodies.find((b) => b.path.includes("/anthropic/"))!.body;
    expect(writer).toContain("in Simplified Chinese");
    expect(fake.bodies.filter((b) => !b.path.includes("/anthropic/")).every((b) => b.body.includes("written in Simplified Chinese"))).toBe(true);
  });

  it("finishes a challenge already asked for after the portal turns challenges off", async () => {
    const r = await readyReading();
    await challenge(r.id, r.cookie);
    await setMode("off");
    await drain(ai({ writer: [{ text: ANOTHER }] }));
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ status: "ready" });
  });

  it("revises once; if the checks still fail it fails, and may be asked once more after an hour", async () => {
    const r = await readyReading();
    await challenge(r.id, r.cookie);
    await drain(ai({ writer: [{ text: ANOTHER }, { text: ANOTHER }], checker_1: [{ text: FAIL }, { text: FAIL }] }));
    expect(await row(r.id)).toMatchObject({ status: "failed", attempts: 1 });
    const soon = await challenge(r.id, r.cookie);
    const body = (await soon.json()) as { error: string; retryAt: string };
    expect([soon.status, body.error]).toEqual([429, "wait"]);
    expect(Date.parse(body.retryAt) - (await row(r.id))!.failed_at!.getTime()).toBe(3_600_000);
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "free", status: "failed", retryAt: body.retryAt });

    await admin`update reading_challenge set failed_at = now() - interval '61 minutes' where paid_reading_id = ${r.id}`;
    expect((await challenge(r.id, r.cookie)).status).toBe(200);
    expect(await row(r.id)).toMatchObject({ status: "writing", attempts: 2 });
    await drain(ai({ writer: [{ text: ANOTHER }, { text: ANOTHER }], checker_2: [{ text: FAIL }, { text: FAIL }] }));
    expect(await row(r.id)).toMatchObject({ status: "failed", attempts: 2 });
    await admin`update reading_challenge set failed_at = now() - interval '2 hours' where paid_reading_id = ${r.id}`;
    expect((await challenge(r.id, r.cookie)).status).toBe(409);
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, status: "failed", retryAt: null });
  });

  it("fails when the writer declines the question", async () => {
    const r = await readyReading();
    await challenge(r.id, r.cookie);
    await drain(ai({ writer: [{ text: '{"declined":"unsafe_question"}' }] }));
    expect((await row(r.id))!.status).toBe("failed");
  });

  it("ignores a repeated or late message", async () => {
    const r = await readyReading();
    await challenge(r.id, r.cookie);
    const first = queue.sent[0]!;
    await drain(ai({ writer: [{ text: ANOTHER }] }));
    queue.sent.push(first);
    await drain(ai({ writer: [{ text: "not json" }] }));
    expect((await row(r.id))!.status).toBe("ready");
  });
});

describe("paid challenges", () => {
  const webhook = async (type: string, object: Record<string, unknown>) => {
    const payload = JSON.stringify({ id: `evt_${Math.random().toString(36).slice(2)}`, type, data: { object } });
    return app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
  };
  const paid = (id: string, session: string, amount = 300) => webhook("checkout.session.completed", { id: session, payment_status: "paid", amount_total: amount, currency: "sgd", payment_intent: `pi_ch_${id}`, metadata: { challenge_for: id } });
  const charged = async (r: { id: string; cookie: string }) => {
    const res = await challenge(r.id, r.cookie);
    expect(res.status).toBe(200);
    return { url: ((await res.json()) as { url: string }).url, session: (await admin<{ s: string }[]>`select stripe_session_id as s from reading_challenge where paid_reading_id = ${r.id}`)[0]!.s };
  };
  const full = async (id: string) => (await admin<{ status: string; amount_minor: number | null; currency: string | null; payment_intent: string | null; refund_id: string | null }[]>`select status, amount_minor, currency, payment_intent, refund_id from reading_challenge where paid_reading_id = ${id}`)[0];

  beforeEach(async () => {
    await setMode("paid");
    await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('challenge', 'one', 'sgd', 'live', 200, 'price_ch_one'), ('challenge', 'three', 'sgd', 'live', 300, 'price_ch_three')`;
  });

  it("charges through its own Stripe checkout, in the reading's currency, and starts writing once paid", async () => {
    const r = await readyReading();
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "paid", price: 300 });
    const { url, session } = await charged(r);
    expect(url).toContain("/pay/");
    const c = stripe.calls.find((x) => x.method === "POST" && x.path === "/v1/checkout/sessions")!;
    expect(c.headers.get("idempotency-key")).toMatch(new RegExp(`^challenge-${r.id}-`));
    expect(Object.fromEntries(c.body)).toMatchObject({ "line_items[0][price]": "price_ch_three", "metadata[challenge_for]": r.id, success_url: `${env.APP_URL}/ask/${r.id}` });
    expect(c.body.get("metadata[reading_id]")).toBeNull();
    expect(c.body.get("client_reference_id")).toBeNull();
    expect(await full(r.id)).toMatchObject({ status: "awaiting_payment", amount_minor: 300, currency: "sgd" });

    await paid(r.id, session);
    await paid(r.id, session);
    expect(await full(r.id)).toMatchObject({ status: "writing", payment_intent: `pi_ch_${r.id}` });
    expect(queue.sent.filter((m) => "step" in m)).toEqual([{ readingId: r.id, step: "write", tries: 0, challenge: true }]);
    expect((await admin<{ status: string }[]>`select status from paid_reading where id = ${r.id}`)[0]!.status).toBe("ready");
  });

  it("refunds a payment of the wrong amount, with its own idempotency key, and marks it refunded when Stripe says so", async () => {
    const r = await readyReading();
    const { session } = await charged(r);
    await paid(r.id, session, 100);
    expect((await full(r.id))!.status).toBe("refunding");
    await drain(ai({}));
    const refund = stripe.calls.find((x) => x.path === "/v1/refunds");
    expect(refund?.headers.get("idempotency-key")).toBe(`refund-challenge-${r.id}`);
    expect((await full(r.id))!.refund_id).toMatch(/^re_/);
    await webhook("charge.refunded", { id: "ch_1", payment_intent: `pi_ch_${r.id}`, refunds: { data: [{ id: "re_x" }] } });
    expect((await full(r.id))!.status).toBe("refunded");
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, status: "refunded" });
  });

  it("refunds a paid challenge that can't be written; no free retry", async () => {
    const r = await readyReading();
    const { session } = await charged(r);
    await paid(r.id, session);
    await drain(ai({ writer: [{ text: ANOTHER }, { text: ANOTHER }], checker_1: [{ text: FAIL }, { text: FAIL }] }));
    expect(await full(r.id)).toMatchObject({ status: "refunding", refund_id: expect.stringMatching(/^re_/) });
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: null, retryAt: null });
  });

  it("offers it again after an unpaid checkout expires, with a new checkout", async () => {
    const r = await readyReading();
    const { session } = await charged(r);
    await webhook("checkout.session.expired", { id: session, metadata: { challenge_for: r.id } });
    expect((await full(r.id))!.status).toBe("expired");
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "paid", status: null });
    const again = await charged(r);
    expect(again.session).not.toBe(session);
    const keys = stripe.calls.filter((x) => x.method === "POST" && x.path === "/v1/checkout/sessions").map((x) => x.headers.get("idempotency-key"));
    expect(new Set(keys).size).toBe(2);
  });

  it("closes an unpaid checkout and starts a free challenge when the portal has switched to Free", async () => {
    const r = await readyReading();
    const { session } = await charged(r);
    await setMode("free");
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ offer: "free" });
    expect((await challenge(r.id, r.cookie)).status).toBe(200);
    expect(await full(r.id)).toMatchObject({ status: "writing", amount_minor: null });
    expect(stripe.calls.some((x) => x.method === "POST" && x.path === `/v1/checkout/sessions/${session}/expire`)).toBe(true);
  });

  it("asking again while the checkout is open returns the same checkout", async () => {
    const r = await readyReading();
    const first = await charged(r);
    const second = await charged(r);
    expect(second).toEqual(first);
    expect(stripe.calls.filter((x) => x.method === "POST" && x.path === "/v1/checkout/sessions")).toHaveLength(1);
  });

  it("confirms the payment from Stripe when the person comes back before the webhook", async () => {
    const r = await readyReading();
    const { session } = await charged(r);
    stripe = fakeStripe({ "GET /v1/checkout/sessions/": () => ({ json: { id: session, payment_status: "paid", amount_total: 300, currency: "sgd", payment_intent: "pi_back" } }) });
    expect((await view(r.id, r.cookie)).challenge).toMatchObject({ status: "writing" });
  });

  it("the sweep fails a stuck free one, refunds a stuck paid one, retries a lost refund and closes an old checkout", async () => {
    const [a, b, c, d] = [await readyReading(), await readyReading(), await readyReading(), await readyReading()];
    await admin`insert into reading_challenge (paid_reading_id, status, step, progress_at) values (${a.id}, 'writing', 'check_1', now() - interval '16 minutes')`;
    await admin`insert into reading_challenge (paid_reading_id, status, step, amount_minor, currency, stripe_mode, payment_intent, progress_at) values (${b.id}, 'writing', 'write', 300, 'sgd', 'live', 'pi_b', now() - interval '16 minutes')`;
    await admin`insert into reading_challenge (paid_reading_id, status, amount_minor, currency, stripe_mode, payment_intent, progress_at) values (${c.id}, 'refunding', 300, 'sgd', 'live', 'pi_c', now() - interval '11 minutes')`;
    await admin`insert into reading_challenge (paid_reading_id, status, amount_minor, currency, stripe_mode, created_at) values (${d.id}, 'awaiting_payment', 300, 'sgd', 'live', now() - interval '61 minutes')`;
    await sweep(deps(ai({})), new Date());
    expect([(await full(a.id))!.status, (await full(b.id))!.status, (await full(d.id))!.status]).toEqual(["failed", "refunding", "expired"]);
    const refunds = queue.sent.filter((m) => "step" in m && m.step === "refund");
    expect(refunds.map((m) => m.readingId).sort()).toEqual([b.id, c.id].sort());
    expect(refunds.every((m) => (m as { challenge?: true }).challenge)).toBe(true);
  });
});
