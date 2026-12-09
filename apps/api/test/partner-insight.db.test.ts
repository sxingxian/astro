import { randomUUID } from "node:crypto";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { sweep } from "@astro/app-core/paid/sweep";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handlePartnerCall, partnerTeller, sign, type Envelope, type Method, type PartnerResult } from "../src/partner";
import { admin, closeAll, dbUrl, env, http } from "./helpers";
import { DRAFT, FAIL, fakeAi, MASTER, seedPaidSetup } from "./paid-fixtures";

// Paid AI insight for a partner's Telegram person (spec 2026-12-10): quote, order (idempotent on the Stars charge),
// Astro's real pipeline, then the partner is told and fetches the outcome. No Stripe, no email.

const KEY = "a".repeat(64);
let sent: StepMessage[] = [];
let told: string[] = [];
let mails = 0;
let tellWorks = true;
const send = async (m: StepMessage) => void sent.push(m);
const deps = () => ({ db: http, key: KEY, now: () => Date.now(), send });

async function call<T>(method: Method, args: Record<string, unknown>) {
  const base = { method, args, ts: Date.now(), nonce: randomUUID().replace(/-/g, "") };
  return (await handlePartnerCall(deps(), { ...base, sig: await sign(KEY, base) })) as PartnerResult<T>;
}
const pipe = (ai: ReturnType<typeof fakeAi>): PipelineDeps => ({
  db: http,
  fetch: ai.fetch,
  now: () => new Date(),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send,
  sendMany: async (ms) => void sent.push(...ms),
  mail: async () => void (mails += 1),
  appUrl: env.APP_URL,
  stripeFor: () => {
    throw new Error("no Stripe for a partner order");
  },
  tellPartner: async (id) => (told.push(id), tellWorks)
});
async function drain(ai: ReturnType<typeof fakeAi>) {
  for (let i = 0; i < 20 && sent.length; i++) await runStep(pipe(ai), sent.shift()!);
}
const row = async (id: string) =>
  (await admin<{ status: string; currency: string; amount_minor: number; user_id: string | null; partner_told_at: Date | null; question: string; refund_reason: string | null }[]>`
    select status, currency, amount_minor, user_id, partner_told_at, question, refund_reason from paid_reading where id = ${id}`)[0]!;

/** A finished free card of the day for a new partner person. */
async function finished(spread: "one" | "three" = "one") {
  const person = randomUUID();
  const s = (await call<{ sessionId: string }>("startDraw", { person, spread, timeZone: "Asia/Singapore", deck: "astro" })) as { ok: true; data: { sessionId: string } };
  if (spread === "one") await call("pick", { person, sessionId: s.data.sessionId, stage: "single", positions: [3] });
  else {
    await call("pick", { person, sessionId: s.data.sessionId, stage: "majors", positions: [0, 1, 2] });
    await call("pick", { person, sessionId: s.data.sessionId, stage: "minors", positions: [0, 1, 2] });
  }
  return { person, sessionId: s.data.sessionId };
}
const order = (p: { person: string; sessionId: string }, charge = `stxt_${randomUUID()}`, question = "What should I focus on this week?") =>
  call<{ orderId: string; status: string }>("orderInsight", { ...p, question, charge, stars: 25 });

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await seedPaidSetup();
});
afterAll(closeAll);
beforeEach(async () => {
  sent = [];
  told = [];
  mails = 0;
  tellWorks = true;
  await admin`insert into app_setting (key, value) values ('telegram_partner_on', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});

describe("partner insight: before payment", () => {
  it("quotes only a finished reading of this person, without a crisis question, and says when insights are off", async () => {
    const p = await finished();
    expect(await call("quoteInsight", { ...p, question: "" })).toEqual({ ok: true, data: {} });
    expect(await call("quoteInsight", { ...p, person: randomUUID(), question: "" })).toEqual({ ok: false, error: "not_found" });
    expect(await call("quoteInsight", { ...p, question: "I want to die" })).toEqual({ ok: false, error: "support" });
    expect(await call("quoteInsight", { ...p, question: "x".repeat(281) })).toEqual({ ok: false, error: "bad_request" });
    const person = randomUUID();
    const open = (await call<{ sessionId: string }>("startDraw", { person, spread: "one", timeZone: "Asia/Singapore", deck: "astro" })) as { ok: true; data: { sessionId: string } };
    expect(await call("quoteInsight", { person, sessionId: open.data.sessionId, question: "" })).toEqual({ ok: false, error: "not_complete" });
    // Paid readings not set up (no queue): offered nowhere.
    const base = { method: "quoteInsight" as const, args: { ...p, question: "" }, ts: Date.now(), nonce: randomUUID().replace(/-/g, "") };
    expect(await handlePartnerCall({ ...deps(), send: undefined }, { ...base, sig: await sign(KEY, base) })).toEqual({ ok: false, error: "paused" });
    expect(await call("status", {})).toEqual({ ok: true, data: { on: true, paused: false, insights: true } });
  });
});

describe("partner insight: paid", () => {
  it("writes and checks it as usual, with no Stripe and no email, then tells the partner, who fetches it", async () => {
    const p = await finished("three");
    const o = (await order(p)) as { ok: true; data: { orderId: string; status: string } };
    expect(o.data.status).toBe("writing");
    expect(await row(o.data.orderId)).toMatchObject({ status: "writing", currency: "xtr", amount_minor: 25, user_id: null });
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [], checker_2: [] }));
    expect(told).toEqual([o.data.orderId]);
    expect(mails).toBe(0);
    expect((await row(o.data.orderId)).partner_told_at).not.toBeNull();
    const s = (await call<{ status: string; stars: number; insight: { paragraphs: string[]; closing: string } }>("insightStatus", { person: p.person, orderId: o.data.orderId })) as {
      ok: true;
      data: { status: string; stars: number; insight: { paragraphs: string[]; closing: string } };
    };
    expect(s.data).toMatchObject({ status: "ready", stars: 25 });
    expect(s.data.insight.paragraphs).toHaveLength(3);
    // Someone else's id, or a made-up order: not found.
    expect(await call("insightStatus", { person: randomUUID(), orderId: o.data.orderId })).toEqual({ ok: false, error: "not_found" });
  });

  it("is one order per charge, and one insight per reading", async () => {
    const p = await finished();
    const charge = `stxt_${randomUUID()}`;
    const a = (await order(p, charge)) as { ok: true; data: { orderId: string } };
    const b = (await order(p, charge)) as { ok: true; data: { orderId: string } };
    expect(b.data.orderId).toBe(a.data.orderId);
    expect(sent).toHaveLength(1);
    expect(await order(p)).toEqual({ ok: false, error: "exists" });
    // The same charge can't be claimed by another person.
    const q = await finished();
    expect(await order(q, charge)).toEqual({ ok: false, error: "exists" });
  });

  it("refunds when the checks fail: marked refunded at once, the partner told and the reason given", async () => {
    const p = await finished();
    const o = (await order(p)) as { ok: true; data: { orderId: string } };
    await drain(fakeAi({ writer: [{ text: DRAFT }, { text: DRAFT }], checker_1: [{ text: FAIL }, { text: FAIL }], checker_2: [] }));
    expect(await row(o.data.orderId)).toMatchObject({ status: "refunded", refund_reason: "checks_failed" });
    expect(told).toEqual([o.data.orderId]);
    expect(await call("insightStatus", { person: p.person, orderId: o.data.orderId })).toMatchObject({ ok: true, data: { status: "refunded", insight: null, refundReason: "checks_failed" } });
  });

  it("tells the partner again from the sweep when it didn't hear the first time", async () => {
    const p = await finished();
    const o = (await order(p)) as { ok: true; data: { orderId: string } };
    tellWorks = false;
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [], checker_2: [] }));
    expect((await row(o.data.orderId)).partner_told_at).toBeNull();
    await admin`update paid_reading set ready_at = now() - interval '2 minutes' where id = ${o.data.orderId}`;
    tellWorks = true;
    told = [];
    const out = await sweep(pipe(fakeAi({ writer: [], checker_1: [], checker_2: [] })), new Date());
    expect(out.partnerTold).toBe(1);
    expect(told).toEqual([o.data.orderId]);
  });

  it("forget keeps the payment record without its question or insight", async () => {
    const p = await finished();
    const o = (await order(p)) as { ok: true; data: { orderId: string } };
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [], checker_2: [] }));
    await call("forgetPerson", { person: p.person });
    expect(await row(o.data.orderId)).toMatchObject({ status: "ready", question: "", amount_minor: 25 });
    expect(await call("insightStatus", { person: p.person, orderId: o.data.orderId })).toMatchObject({ ok: true, data: { status: "ready", insight: null } });
  });

  it("caps a person at 10 insights in 24 hours", async () => {
    const person = randomUUID();
    const sessions: string[] = [];
    for (let i = 0; i < 11; i++) {
      const [s] = await admin<{ id: string }[]>`insert into draw_session (partner_subject, spread, local_day, time_zone, status, kind, deck)
        values (${`metadosi:${person}`}, 'one', ${`2026-01-${String(i + 1).padStart(2, "0")}`}::date, 'UTC', 'complete', 'daily', 'astro') returning id`;
      sessions.push(s!.id);
    }
    for (let i = 0; i < 10; i++) expect((await order({ person, sessionId: sessions[i]! })).ok).toBe(true);
    expect(await order({ person, sessionId: sessions[10]! })).toEqual({ ok: false, error: "limit" });
  });
});

describe("telling the partner", () => {
  it("signs insightDone with the shared key and counts only an ok answer", async () => {
    const got: Envelope[] = [];
    const tell = partnerTeller({ call: async (e) => (got.push(e as Envelope), { ok: true }) }, KEY)!;
    const id = randomUUID();
    expect(await tell(id)).toBe(true);
    const e = got[0]!;
    expect(e).toMatchObject({ method: "insightDone", args: { orderId: id } });
    expect(e.sig).toBe(await sign(KEY, e));
    expect(await partnerTeller({ call: async () => ({ ok: false }) }, KEY)!(id)).toBe(false);
    expect(partnerTeller(undefined, KEY)).toBeUndefined();
    expect(partnerTeller({ call: async () => ({ ok: true }) }, "short")).toBeUndefined();
  });
});
