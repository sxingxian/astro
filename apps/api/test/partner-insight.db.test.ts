import { randomUUID } from "node:crypto";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { sweep } from "@astro/app-core/paid/sweep";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handlePartnerCall, partnerTeller, sign, type Envelope, type Method, type PartnerResult } from "../src/partner";
import { admin, closeAll, dbUrl, env, http } from "./helpers";
import { DRAFT, FAIL, fakeAi, MASTER, seedPaidSetup } from "./paid-fixtures";

// A partner's Telegram person's paid reading (spec 2026-12-10, revised): quote, order (idempotent on the Stars charge)
// with its own paid draw, picks, Astro's real pipeline, then the partner is told and fetches the outcome. No Stripe, no email.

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

const Q = "What should I focus on this week?";
const order = (person: string, spread: "one" | "three" = "one", charge = `stxt_${randomUUID()}`, question = Q) =>
  call<{ orderId: string; sessionId: string; status: string }>("orderInsight", { person, spread, question, charge, stars: 25, deck: "astro", timeZone: "Asia/Singapore" });
type Ordered = { ok: true; data: { orderId: string; sessionId: string; status: string } };
/** Picks every card of the order's paid draw, as the person would through the partner. */
async function pickAll(person: string, o: Ordered, spread: "one" | "three" = "one") {
  if (spread === "one") return call<{ status: string }>("pick", { person, sessionId: o.data.sessionId, stage: "single", positions: [3] });
  await call("pick", { person, sessionId: o.data.sessionId, stage: "majors", positions: [0, 1, 2] });
  return call<{ status: string }>("pick", { person, sessionId: o.data.sessionId, stage: "minors", positions: [0, 1, 2] });
}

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

describe("partner paid reading: before payment", () => {
  it("quotes a question unless it's a crisis or empty, and says when paid readings are off", async () => {
    const person = randomUUID();
    expect(await call("quoteInsight", { person, question: Q })).toEqual({ ok: true, data: {} });
    expect(await call("quoteInsight", { person, question: "I want to die" })).toEqual({ ok: false, error: "support" });
    expect(await call("quoteInsight", { person, question: "  " })).toEqual({ ok: false, error: "bad_request" });
    expect(await call("quoteInsight", { person, question: "x".repeat(281) })).toEqual({ ok: false, error: "bad_request" });
    // Paid readings not set up (no queue): offered nowhere.
    const base = { method: "quoteInsight" as const, args: { person, question: Q }, ts: Date.now(), nonce: randomUUID().replace(/-/g, "") };
    expect(await handlePartnerCall({ ...deps(), send: undefined }, { ...base, sig: await sign(KEY, base) })).toEqual({ ok: false, error: "paused" });
    expect(await call("status", {})).toEqual({ ok: true, data: { on: true, paused: false, insights: true, ziwei: false, numbers: false } });
  });
});

describe("partner paid reading: paid", () => {
  it("shuffles a new paid deck (not today's free one), waits for the picks, then writes and checks as usual", async () => {
    const person = randomUUID();
    // Today's free reading doesn't stop a paid one, and the paid one doesn't use up the free one.
    const free = (await call<{ sessionId: string }>("startDraw", { person, spread: "three", timeZone: "Asia/Singapore", deck: "astro" })) as { ok: true; data: { sessionId: string } };
    const o = (await order(person, "three")) as Ordered;
    expect(o.data.status).toBe("picking");
    expect(o.data.sessionId).not.toBe(free.data.sessionId);
    const r = (await call<{ status: string; decks: { stage: string; fingerprint: string; picks: number[] }[] }>("getReading", { person, sessionId: o.data.sessionId })) as {
      ok: true;
      data: { status: string; decks: { stage: string; fingerprint: string; picks: number[] }[] };
    };
    expect(r.data.status).toBe("picking");
    expect(r.data.decks.map((d) => d.stage)).toEqual(["majors", "minors"]);
    expect(await row(o.data.orderId)).toMatchObject({ status: "picking", currency: "xtr", amount_minor: 25, user_id: null, question: Q });
    expect(sent).toHaveLength(0);
    expect(await call("insightStatus", { person, orderId: o.data.orderId })).toMatchObject({ ok: true, data: { status: "picking", sessionId: o.data.sessionId } });

    expect(await pickAll(person, o, "three")).toMatchObject({ ok: true, data: { status: "complete" } });
    expect(sent).toHaveLength(1);
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [], checker_2: [] }));
    expect(told).toEqual([o.data.orderId]);
    expect(mails).toBe(0);
    const s = (await call<{ status: string; stars: number; insight: { paragraphs: string[] } }>("insightStatus", { person, orderId: o.data.orderId })) as {
      ok: true;
      data: { status: string; stars: number; insight: { paragraphs: string[] } };
    };
    expect(s.data).toMatchObject({ status: "ready", stars: 25 });
    expect(s.data.insight.paragraphs).toHaveLength(3);
    // Someone else's id: not found, and they can't see or pick the paid draw either.
    expect(await call("insightStatus", { person: randomUUID(), orderId: o.data.orderId })).toEqual({ ok: false, error: "not_found" });
    expect(await call("getReading", { person: randomUUID(), sessionId: o.data.sessionId })).toMatchObject({ ok: false, error: "not_found" });
  });

  it("is one order per charge; the same charge can't be claimed by another person", async () => {
    const person = randomUUID();
    const charge = `stxt_${randomUUID()}`;
    const a = (await order(person, "one", charge)) as Ordered;
    const b = (await order(person, "one", charge)) as Ordered;
    expect(b.data).toEqual(a.data);
    expect(await order(randomUUID(), "one", charge)).toEqual({ ok: false, error: "exists" });
  });

  it("takes a reading bought from the partner by card (sgd or usd, mdc_ charge), once; the charge shape must match how it was paid", async () => {
    const person = randomUUID();
    const charge = `mdc_${"A1b2_C3d4-".repeat(4)}xyz`;
    const args = { person, spread: "one", question: Q, charge, credit: { currency: "sgd", minor: 182 }, deck: "astro", timeZone: "Asia/Singapore" };
    const a = (await call<{ orderId: string; sessionId: string; status: string }>("orderInsight", args)) as Ordered;
    expect(a.data.status).toBe("picking");
    expect(await row(a.data.orderId)).toMatchObject({ status: "picking", currency: "sgd", amount_minor: 182, user_id: null });
    expect(await call("orderInsight", args)).toEqual(a);
    // Both ways, neither way, a Stars charge with a credit, or a credit charge with Stars: refused before anything happens.
    expect(await call("orderInsight", { ...args, stars: 25 })).toEqual({ ok: false, error: "bad_request" });
    const none = { ...args, credit: undefined };
    expect(await call("orderInsight", none)).toEqual({ ok: false, error: "bad_request" });
    expect(await call("orderInsight", { ...args, charge: `stxt_${randomUUID()}` })).toEqual({ ok: false, error: "bad_request" });
    expect(await call("orderInsight", { ...none, charge: `mdc_${"B".repeat(43)}`, stars: 25 })).toEqual({ ok: false, error: "bad_request" });
    expect(await call("orderInsight", { ...args, charge: `mdc_${"C".repeat(43)}`, credit: { currency: "eur", minor: 182 } })).toEqual({ ok: false, error: "bad_request" });
    // A pack bought outside Singapore was paid in USD: its reading is worth USD.
    const usd = (await call<{ orderId: string }>("orderInsight", { ...args, person: randomUUID(), charge: `mdc_${"D".repeat(43)}`, credit: { currency: "usd", minor: 131 } })) as Ordered;
    expect(await row(usd.data.orderId)).toMatchObject({ currency: "usd", amount_minor: 131 });
    // The database holds the same line: a partner row in sgd needs a credit charge.
    await expect(admin`update paid_reading set partner_charge = ${`stxt_${randomUUID()}`} where id = ${a.data.orderId}`).rejects.toThrow(/paid_reading_partner_check/);
  });

  it("starts writing once on a repeated last pick", async () => {
    const person = randomUUID();
    const o = (await order(person)) as Ordered;
    await pickAll(person, o);
    await pickAll(person, o);
    expect(sent).toHaveLength(1);
  });

  it("picks for the person after 7 days, then writes", async () => {
    const person = randomUUID();
    const o = (await order(person, "three")) as Ordered;
    await admin`update paid_reading set paid_at = now() - interval '8 days' where id = ${o.data.orderId}`;
    await sweep(pipe(fakeAi({ writer: [], checker_1: [], checker_2: [] })), new Date());
    expect((await row(o.data.orderId)).status).toBe("writing");
  });

  it("refunds when the checks fail: marked refunded at once, the partner told and the reason given", async () => {
    const person = randomUUID();
    const o = (await order(person)) as Ordered;
    await pickAll(person, o);
    await drain(fakeAi({ writer: [{ text: DRAFT }, { text: DRAFT }], checker_1: [{ text: FAIL }, { text: FAIL }], checker_2: [] }));
    expect(await row(o.data.orderId)).toMatchObject({ status: "refunded", refund_reason: "checks_failed" });
    expect(told).toEqual([o.data.orderId]);
    expect(await call("insightStatus", { person, orderId: o.data.orderId })).toMatchObject({ ok: true, data: { status: "refunded", insight: null, refundReason: "checks_failed" } });
  });

  it("tells the partner again from the sweep when it didn't hear the first time", async () => {
    const person = randomUUID();
    const o = (await order(person)) as Ordered;
    await pickAll(person, o);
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

  it("forget keeps a reading being picked, and only the payment record of a finished one", async () => {
    const person = randomUUID();
    const done = (await order(person)) as Ordered;
    await pickAll(person, done);
    await drain(fakeAi({ writer: [{ text: DRAFT }], checker_1: [], checker_2: [] }));
    const open = (await order(person)) as Ordered;
    await call("forgetPerson", { person });
    expect(await row(done.data.orderId)).toMatchObject({ status: "ready", question: "", amount_minor: 25 });
    expect(await call("insightStatus", { person, orderId: done.data.orderId })).toMatchObject({ ok: true, data: { status: "ready", insight: null } });
    expect(await call("getReading", { person, sessionId: open.data.sessionId })).toMatchObject({ ok: true, data: { status: "picking" } });
  });

  it("caps a person at 10 paid readings in 24 hours", async () => {
    const person = randomUUID();
    for (let i = 0; i < 10; i++) expect((await order(person)).ok).toBe(true);
    expect(await order(person)).toEqual({ ok: false, error: "limit" });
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
