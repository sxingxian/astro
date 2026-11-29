import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { encryptKey } from "@astro/server";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, MASTER, paidEnv, seedPaidSetup, stripeSignature } from "./paid-fixtures";

type Reply = { status?: number; text?: string };
type Script = { writer: Reply[]; checker_1: Reply[]; checker_2: Reply[]; fallback?: Reply[] };
const DRAFT = JSON.stringify({ paragraphs: ["The Star behind you says hope.", "The Magician says you have the tools.", "The Chariot reversed says pace yourself."], closing: "What skill will you grow?" });
const PASS = JSON.stringify({ pass: true, issues: [] });
const FAIL = JSON.stringify({ pass: false, issues: ["Names the Tower, which wasn't drawn."] });

/** A stand-in AI gateway: each provider's path answers for one role, in order. Records every request body. */
function fakeAi(script: Script) {
  const bodies: { path: string; body: string }[] = [];
  const next = (k: keyof Script) => script[k]?.shift() ?? { text: PASS };
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    bodies.push({ path: url.pathname, body: String(init?.body ?? "") });
    const p = url.pathname;
    const role: keyof Script = p.includes("/anthropic/") ? "writer" : p.includes("/openai/") ? "checker_1" : p.includes("google-ai-studio") ? "checker_2" : "fallback";
    const r = next(role);
    if (r.status && r.status !== 200) return new Response("busy", { status: r.status });
    const text = r.text ?? PASS;
    const json = role === "writer" ? { content: [{ type: "text", text }] } : role === "checker_2" ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] };
    return new Response(JSON.stringify(json), { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, bodies };
}

let queue = fakeQueue();
const mails: { to: string; subject: string }[] = [];

/** A reading paid for (through the real webhook) with all its cards picked: writing, first message queued. */
async function writingReading() {
  const p = await person();
  const r = await awaitingReading(p.uid);
  const app = createApp({ db: () => http, fetch: fakeStripe().fetch });
  const e = paidEnv(queue);
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: 700, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { reading_id: r.id } } } });
  await app.request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, e);
  const post = (body: unknown) => app.request(`/api/ask/${r.id}/pick`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie: p.cookie }, body: JSON.stringify(body) }, e);
  await post({ stage: "majors", positions: [0, 1, 2] });
  await post({ stage: "minors", positions: [0, 1, 2] });
  return { id: r.id, uid: p.uid };
}

/** Runs queued messages until none are left (at most 20). */
async function drain(ai: ReturnType<typeof fakeAi>) {
  const stripe = fakeStripe();
  const deps: PipelineDeps = {
    db: http,
    fetch: ai.fetch,
    now: () => new Date(),
    masterKey: MASTER,
    gatewayUrl: "http://127.0.0.1:8799/gateway",
    send: async (m) => void queue.sent.push(m),
    sendMany: async (ms) => void queue.sent.push(...ms),
    mail: async (m) => void mails.push({ to: m.to, subject: m.subject }),
    appUrl: env.APP_URL,
    stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: stripe.fetch })
  };
  for (let i = 0; i < 20 && queue.sent.length; i++) {
    const m = queue.sent.shift() as StepMessage;
    const c0 = process.cpuUsage();
    await runStep(deps, m);
    const c = process.cpuUsage(c0);
    if (process.env.CPU_REPORT) console.log(`cpu ${m.step}: ${((c.user + c.system) / 1000).toFixed(1)} ms`);
  }
  return stripe;
}
const row = async (id: string) =>
  (await admin<{ status: string; step: string | null; revised: boolean; refund_reason: string | null; services: Record<string, { id: string; company: string }> | null; draft: { paragraphs: string[] } | null }[]>`select status, step, revised, refund_reason, services, draft from paid_reading where id = ${id}`)[0]!;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  mails.length = 0;
  await seedPaidSetup();
});
afterAll(closeAll);

describe("the reading pipeline", () => {
  it("writes, checks twice and marks the reading ready, using three different companies, and emails the person", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    const after = await row(r.id);
    expect(after.status).toBe("ready");
    expect(new Set(Object.values(after.services!).map((s) => s.company)).size).toBe(3);
    expect(after.draft?.paragraphs).toHaveLength(3);
    expect(mails.map((m) => m.subject)).toEqual(["Your reading is ready"]);
  });

  it.runIf(process.env.CPU_REPORT)("cpu: warm runs", async () => {
    for (let k = 0; k < 4; k++) {
      await writingReading();
      if (process.env.CPU_REPORT) console.log(`--- run ${k}`);
      await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    }
  });

  it("revises once when a checker flags it, then becomes ready when both checks pass", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ text: DRAFT }, { text: DRAFT }], checker_1: [{ text: FAIL }, { text: PASS }], checker_2: [{ text: PASS }] }));
    expect(await row(r.id)).toMatchObject({ status: "ready", revised: true });
  });

  it("refunds when a check still fails after the revision", async () => {
    const r = await writingReading();
    const stripe = await drain(fakeAi({ writer: [{ text: DRAFT }, { text: DRAFT }], checker_1: [{ text: PASS }, { text: PASS }], checker_2: [{ text: FAIL }, { text: FAIL }] }));
    expect(await row(r.id)).toMatchObject({ status: "refunding", refund_reason: "checks_failed" });
    expect(stripe.calls.map((c) => c.path)).toEqual(["/v1/refunds"]);
    expect(stripe.calls[0]!.headers.get("idempotency-key")).toBe(`refund-${r.id}`);
    expect(mails.map((m) => m.subject)).toEqual(["You've been refunded"]);
  });

  it("falls back to the next company's service when one times out, and cools the failed one down", async () => {
    const [a] = await seedPaidSetup();
    const [d] = await admin<{ id: string }[]>`insert into ai_service (provider, name, company, base_url, model, enabled, last_test_ok) values ('openai_compatible', 'Mistral', 'Mistral', 'http://127.0.0.1:8799/mistral', 'm', true, true) returning id`;
    const box = await encryptKey(MASTER, "key-d-0123456789abcdef", d!.id);
    await admin`update ai_service set key_ciphertext = ${Buffer.from(box.ciphertext)}, key_iv = ${Buffer.from(box.iv)} where id = ${d!.id}`;
    await admin`update ai_role_slot set position = 3 where role = 'writer' and position = 2`;
    await admin`update ai_role_slot set position = 2 where role = 'writer' and position = 1`;
    await admin`insert into ai_role_slot (role, position, service_id) values ('writer', 1, ${d!.id})`;
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ status: 504 }], fallback: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    const after = await row(r.id);
    expect(after.status).toBe("ready");
    expect(after.services!.writer!.company).toBe("Mistral");
    const [cool] = await admin<{ cooldown_until: Date | null }[]>`select cooldown_until from ai_service where id = ${a!}`;
    expect(cool!.cooldown_until!.getTime()).toBeGreaterThan(Date.now());
  });

  it("refunds with no_service when a role runs out of usable services", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ status: 500 }, { status: 500 }, { status: 500 }], checker_1: [], checker_2: [] }));
    expect(await row(r.id)).toMatchObject({ status: "refunding", refund_reason: "no_service" });
  });

  it("refunds when the writer declines the question", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ text: '{"declined":"unsafe_question"}' }], checker_1: [], checker_2: [] }));
    expect(await row(r.id)).toMatchObject({ status: "refunding", refund_reason: "unsafe_question" });
  });

  it("does nothing for a duplicate or late message", async () => {
    const r = await writingReading();
    const first = queue.sent[0]!;
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    queue.sent.push(first, { readingId: r.id, step: "check_1", tries: 0 });
    const ai = fakeAi({ writer: [], checker_1: [], checker_2: [] });
    await drain(ai);
    expect(ai.bodies).toHaveLength(0);
    expect((await row(r.id)).status).toBe("ready");
  });

  it("never sends the person's name, email or account id to an AI service", async () => {
    const r = await writingReading();
    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    await drain(ai);
    const [u] = await admin<{ email: string }[]>`select email from "user" where id = ${r.uid}`;
    for (const b of ai.bodies) {
      expect(b.body).not.toContain(u!.email);
      expect(b.body).not.toContain(r.uid);
    }
    expect(ai.bodies[0]!.body).toContain("What should I focus on?");
  });

  it("sends the published meanings for exactly the drawn cards, and no others", async () => {
    const r = await writingReading();
    const [drawn] = await admin<{ cards: string[] }[]>`select array_agg(d."order"[p + 1] order by d.stage, p) as cards from paid_reading pr join draw_deck d on d.session_id = pr.draw_session_id, unnest(d.picks) p where pr.id = ${r.id}`;
    const card = drawn!.cards[0]!;
    await admin`insert into text_version (kind, snapshot, published_by) values ('meanings', ${admin.json({ [`${card}.positions.past`]: "A PUBLISHED PAST MEANING", [`${card}.positions.present`]: "A PUBLISHED PRESENT MEANING", [`${card}.positions.future`]: "A PUBLISHED FUTURE MEANING" })}, null)`;
    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    await drain(ai);
    expect(ai.bodies[0]!.body).toMatch(/A PUBLISHED (PAST|PRESENT|FUTURE) MEANING/);
    const names = (ai.bodies[0]!.body.match(/- (Past|Present|Future) · (theme|clarifier): /g) ?? []).length;
    expect(names).toBe(6);
  });
});
