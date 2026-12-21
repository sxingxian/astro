import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import type { StepMessage } from "@astro/app-core/paid/types";
import { encryptKey } from "@astro/server";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { zhEmail } from "@astro/copy/zh";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, DRAFT, FAIL, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, PASS, seedPaidSetup, stripeSignature } from "./paid-fixtures";

let queue = fakeQueue();
const delays: (number | undefined)[] = [];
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
    send: async (m, o) => void (queue.sent.push(m), delays.push(o?.delaySeconds)),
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
  (await admin<{ status: string; step: string | null; revised: boolean; refund_reason: string | null; services: Record<string, { id: string; company: string }> | null; draft: { paragraphs: string[] } | null; failures: { step: string; company: string; failure: string; error: string }[] | null }[]>`select status, step, revised, refund_reason, services, draft, failures from paid_reading where id = ${id}`)[0]!;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  delays.length = 0;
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

  it("writes a reading bought in Chinese in Chinese: Chinese names and meanings, both checkers told, email in Chinese", async () => {
    const r = await writingReading();
    await admin`update paid_reading set locale = 'zh' where id = ${r.id}`;
    await admin`update "user" set locale = 'zh' where id = ${r.uid}`;
    const ai = fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    await drain(ai);
    expect((await row(r.id)).status).toBe("ready");
    const [writer, c1, c2] = [ai.bodies.find((b) => b.path.includes("/anthropic/"))!, ai.bodies.find((b) => b.path.includes("/openai/"))!, ai.bodies.find((b) => b.path.includes("google-ai-studio"))!];
    expect(writer.body).toContain("Simplified Chinese");
    // Each card under its Chinese name with the English beside it, and its Chinese meaning.
    expect(writer.body).toMatch(/\p{Script=Han}+ \([A-Z][a-z]+[^)]*\), (upright|reversed), (Fire|Water|Air|Earth), (Major \d+|number \d+|court card)\. Astro's meaning: \p{Script=Han}/u);
    for (const b of [c1, c2]) expect(b.body).toContain("written in Simplified Chinese");
    expect(mails.map((m) => m.subject)).toEqual([zhEmail["email.ready.subject"]]);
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
    expect(after.failures).toEqual([expect.objectContaining({ step: "write", failure: "timeout" })]);
    const [cool] = await admin<{ cooldown_until: Date | null; last_error: string; last_error_at: Date | null }[]>`select cooldown_until, last_error, last_error_at from ai_service where id = ${a!}`;
    expect(cool!.cooldown_until!.getTime()).toBeGreaterThan(Date.now());
    expect(cool!.last_error).toMatch(/^timeout: /);
    expect(cool!.last_error_at).not.toBeNull();
  });

  it("tries the same service again a little later when no other company is free and the failure may pass", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ status: 503 }, { text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    const after = await row(r.id);
    expect(after.status).toBe("ready");
    expect(after.failures).toEqual([expect.objectContaining({ step: "write", failure: "server" })]);
    expect(delays).toContain(20);
  });

  it("records a reply in the wrong shape as unusable and tries again", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ text: "Here is your reading, no JSON." }, { text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }));
    const after = await row(r.id);
    expect(after.status).toBe("ready");
    expect(after.failures).toEqual([expect.objectContaining({ failure: "unusable" })]);
    expect(JSON.stringify(after.failures)).not.toContain("no JSON");
  });

  it("refunds at once when the only company left is out of credit", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ status: 429 }], checker_1: [], checker_2: [] }));
    expect(await row(r.id)).toMatchObject({ status: "refunding", refund_reason: "no_service", failures: [expect.objectContaining({ failure: "quota" })] });
  });

  it("refunds with no_service after three failed tries, each one recorded", async () => {
    const r = await writingReading();
    await drain(fakeAi({ writer: [{ status: 500 }, { status: 500 }, { status: 500 }], checker_1: [], checker_2: [] }));
    const after = await row(r.id);
    expect(after).toMatchObject({ status: "refunding", refund_reason: "no_service" });
    expect(after.failures).toHaveLength(3);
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
