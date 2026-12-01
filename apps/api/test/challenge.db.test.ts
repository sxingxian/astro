import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, DRAFT, FAIL, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, seedPaidSetup, stripeSignature, type Script } from "./paid-fixtures";

// "Challenge this reading" (Plan 5 Part 3): once per AI reading, written and checked like the reading.

let queue = fakeQueue();
/** The fake AI, with checkers passing unless told otherwise. */
const ai = (s: Partial<Script>) => fakeAi({ writer: [], checker_1: [], checker_2: [], ...s });
const app = () => createApp({ db: () => http, fetch: fakeStripe().fetch });

const setMode = (mode: string) => admin`insert into app_setting (key, value) values ('challenge_mode', ${JSON.stringify(mode)}::jsonb) on conflict (key) do update set value = excluded.value`;

function deps(ai: ReturnType<typeof fakeAi>, now = () => new Date()): PipelineDeps {
  const stripe = fakeStripe();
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
    stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: stripe.fetch })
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
