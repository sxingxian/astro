import type { PipelineDeps } from "@astro/app-core/paid/pipeline";
import { requestRefund } from "@astro/app-core/paid/refund";
import { sweep } from "@astro/app-core/paid/sweep";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, MASTER, paidEnv, seedPaidSetup, stripeSignature } from "./paid-fixtures";

let queue = fakeQueue();
let stripe = fakeStripe();
const NOW = new Date();
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MIN = 60_000;
const deps = (): PipelineDeps => ({
  db: http,
  fetch,
  now: () => NOW,
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send: async (m) => void queue.sent.push(m),
  sendMany: async (ms) => void queue.sent.push(...ms),
  mail: async () => undefined,
  appUrl: env.APP_URL,
  stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: stripe.fetch })
});

/** A paid reading at a given state, with its decks (through the real webhook). */
async function paid(uid: string, spread: "one" | "three" = "one") {
  const r = await awaitingReading(uid, { spread, amount: spread === "one" ? 400 : 700 });
  const app = createApp({ db: () => http, fetch: fakeStripe().fetch });
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: spread === "one" ? 400 : 700, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { reading_id: r.id } } } });
  await app.request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(fakeQueue()));
  return r.id;
}
const set = (id: string, fields: { status?: string; step?: string | null; progress?: Date; paid?: Date; created?: Date; refundId?: string | null }) =>
  admin`update paid_reading set status = coalesce(${fields.status ?? null}, status), step = ${fields.step === undefined ? admin`step` : fields.step},
    progress_at = coalesce(${fields.progress ?? null}::timestamptz, progress_at), paid_at = coalesce(${fields.paid ?? null}::timestamptz, paid_at),
    created_at = coalesce(${fields.created ?? null}::timestamptz, created_at), refund_id = ${fields.refundId === undefined ? admin`refund_id` : fields.refundId} where id = ${id}`;
const status = async (id: string) => (await admin<{ status: string; refund_reason: string | null; step: string | null }[]>`select status, refund_reason, step from paid_reading where id = ${id}`)[0]!;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  stripe = fakeStripe();
  await admin`delete from paid_reading`;
  await seedPaidSetup();
});
afterAll(closeAll);

describe("the sweep", () => {
  it("moves exactly the readings each rule names", async () => {
    const p = await person();
    const oldUnpaid = await awaitingReading(p.uid);
    await set(oldUnpaid.id, { created: ago(61 * MIN) });
    const freshUnpaid = await awaitingReading(p.uid);
    const slow = await paid(p.uid);
    await set(slow, { status: "writing", step: "check_1", progress: ago(4 * MIN) });
    const recent = await paid(p.uid);
    await set(recent, { status: "writing", step: "write", progress: ago(1 * MIN) });
    const stuck = await paid(p.uid);
    await set(stuck, { status: "writing", step: "check_2", progress: ago(16 * MIN) });
    const lostRefund = await paid(p.uid);
    await set(lostRefund, { status: "refunding", progress: ago(11 * MIN), refundId: null });
    const waiting = await paid(p.uid);
    await set(waiting, { paid: ago(2 * 24 * 60 * MIN) });

    const out = await sweep(deps(), NOW);
    expect(out).toMatchObject({ expired: 1, resent: 1, refunded: 1, retried: 1, autoPicked: 0 });
    expect((await status(oldUnpaid.id)).status).toBe("expired");
    expect((await status(freshUnpaid.id)).status).toBe("awaiting_payment");
    expect(await status(stuck)).toMatchObject({ status: "refunding", refund_reason: "stuck" });
    expect((await status(waiting)).status).toBe("picking");
    expect(queue.sent).toEqual(
      expect.arrayContaining([
        { readingId: slow, step: "check_1", tries: 0 },
        { readingId: stuck, step: "refund", tries: 0 },
        { readingId: lostRefund, step: "refund", tries: 0 }
      ])
    );
    expect(queue.sent.find((m) => m.readingId === recent)).toBeUndefined();
  });

  it("picks the cards at random and starts writing for a reading left unpicked for 7 days", async () => {
    const p = await person();
    const id = await paid(p.uid, "three");
    // One card was already turned before they left: it stays theirs.
    await admin`update draw_deck set picks = '{7}' where stage = 'majors' and session_id = (select draw_session_id from paid_reading where id = ${id})`;
    await set(id, { paid: ago(7 * 24 * 60 * MIN + MIN) });
    expect((await sweep(deps(), NOW)).autoPicked).toBe(1);
    expect(await status(id)).toMatchObject({ status: "writing", step: "write" });
    const [m] = await admin<{ first: number }[]>`select picks[1] as first from draw_deck where stage = 'majors' and session_id = (select draw_session_id from paid_reading where id = ${id})`;
    expect(m!.first).toBe(7);
    const [d] = await admin<{ picks: number }[]>`select sum(cardinality(picks))::int as picks from draw_deck where session_id = (select draw_session_id from paid_reading where id = ${id})`;
    expect(d!.picks).toBe(6);
    expect(queue.sent).toEqual([{ readingId: id, step: "write", tries: 0 }]);
  });

  it("handles at most 20 readings a run; the rest wait for the next", async () => {
    const p = await person();
    for (let i = 0; i < 25; i++) {
      const id = await paid(p.uid);
      await set(id, { status: "writing", step: "write", progress: ago(20 * MIN) });
    }
    const c0 = process.cpuUsage();
    const first = await sweep(deps(), NOW);
    const c = process.cpuUsage(c0);
    if (process.env.CPU_REPORT) console.log(`cpu sweep of 20: ${((c.user + c.system) / 1000).toFixed(1)} ms`);
    expect(first.refunded).toBe(20);
    const second = await sweep(deps(), NOW);
    expect(second.refunded).toBe(5);
  });
});

describe("refunds", () => {
  it("is requested once even if the sweep and the pipeline race", async () => {
    const p = await person();
    const id = await paid(p.uid);
    await set(id, { status: "writing", step: "check_1" });
    const send = async (m: { readingId: string; step: string; tries: number }) => void queue.sent.push(m);
    const results = await Promise.all([requestRefund(http, send, id, "stuck", NOW), requestRefund(http, send, id, "checks_failed", NOW)]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(queue.sent.filter((m) => m.step === "refund")).toHaveLength(1);
  });

  it("leaves a reading refunding when Stripe refuses, and the next try uses the same idempotency key", async () => {
    const p = await person();
    const id = await paid(p.uid);
    await set(id, { status: "writing", step: "check_1" });
    await requestRefund(http, async (m) => void queue.sent.push(m), id, "checks_failed", NOW);
    const { runStep } = await import("@astro/app-core/paid/pipeline");
    stripe = fakeStripe({ "POST /v1/refunds": () => ({ status: 500, json: { error: { type: "api_error" } } }) });
    await expect(runStep(deps(), { readingId: id, step: "refund", tries: 0 })).rejects.toThrow();
    expect((await status(id)).status).toBe("refunding");
    stripe = fakeStripe();
    await runStep(deps(), { readingId: id, step: "refund", tries: 0 });
    expect(stripe.calls[0]!.headers.get("idempotency-key")).toBe(`refund-${id}`);
    const [r] = await admin<{ refund_id: string | null }[]>`select refund_id from paid_reading where id = ${id}`;
    expect(r!.refund_id).toMatch(/^re_/);
    // Already asked Stripe: a repeated message does nothing.
    await runStep(deps(), { readingId: id, step: "refund", tries: 0 });
    expect(stripe.calls).toHaveLength(1);
  });
});

void freshIp;
