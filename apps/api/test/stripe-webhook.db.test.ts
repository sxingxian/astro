import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, seedPaidSetup, stripeSignature, steps } from "./paid-fixtures";

let stripe = fakeStripe();
let queue = fakeQueue();
let now = Date.now();
const app = () => createApp({ db: () => http, fetch: stripe.fetch, now: () => now });

let n = 0;
async function deliver(type: string, object: Record<string, unknown>, opts: { id?: string; signature?: string } = {}) {
  const payload = JSON.stringify({ id: opts.id ?? `evt_${++n}_${Math.random().toString(36).slice(2)}`, type, data: { object } });
  return app().request("/api/stripe/webhook", { method: "POST", headers: { "content-type": "application/json", "stripe-signature": opts.signature ?? (await stripeSignature(payload)) }, body: payload }, paidEnv(queue));
}
const completed = (r: { id: string; session: string }, extra: Record<string, unknown> = {}) => ({ id: r.session, payment_status: "paid", amount_total: 700, currency: "sgd", payment_intent: `pi_${r.id.slice(0, 8)}`, metadata: { reading_id: r.id }, client_reference_id: r.id, ...extra });
const row = async (id: string) =>
  (await admin<{ status: string; draw_session_id: string | null; payment_intent: string | null; refund_reason: string | null; amount_minor: number }[]>`select status, draw_session_id, payment_intent, refund_reason, amount_minor from paid_reading where id = ${id}`)[0]!;
const view = async (id: string, cookie: string) => app().request(`/api/ask/${id}`, { headers: { cookie } }, paidEnv(queue));

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  now = Date.now();
  await seedPaidSetup();
});
afterAll(closeAll);

describe("Stripe webhook", () => {
  it("moves a paid checkout to picking with sealed decks, once, however many times Stripe sends it", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    const id = `evt_dup_${r.id}`;
    for (let i = 0; i < 3; i++) expect((await deliver("checkout.session.completed", completed(r), { id })).status).toBe(200);
    expect((await deliver("checkout.session.completed", completed(r))).status).toBe(200); // a different event, same session
    const after = await row(r.id);
    expect(after).toMatchObject({ status: "picking", payment_intent: `pi_${r.id.slice(0, 8)}` });
    const sessions = await admin<{ kind: string; spread: string; decks: number }[]>`select s.kind, s.spread, (select count(*)::int from draw_deck d where d.session_id = s.id) as decks from draw_session s where s.user_id = ${p.uid}`;
    expect(sessions).toEqual([{ kind: "paid", spread: "three", decks: 2 }]);
    expect(after.draw_session_id).not.toBeNull();
    expect((await admin`select 1 from stripe_event where id = ${id}`).length).toBe(1);
  });

  it("ignores an event with a bad signature, and an event type it doesn't act on", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    expect((await deliver("checkout.session.completed", completed(r), { signature: "t=1,v1=00" })).status).toBe(400);
    expect((await row(r.id)).status).toBe("awaiting_payment");
    expect((await deliver("customer.created", { id: "cus_1" })).status).toBe(200);
  });

  it("never moves a reading backwards: expired after completed, completed after refunded", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    await deliver("checkout.session.completed", completed(r));
    await deliver("checkout.session.expired", { id: r.session, metadata: { reading_id: r.id } });
    expect((await row(r.id)).status).toBe("picking");
    await admin`update paid_reading set status = 'refunded' where id = ${r.id}`;
    await deliver("checkout.session.completed", completed(r));
    expect((await row(r.id)).status).toBe("refunded");
    // An unpaid checkout that closes is marked expired.
    const q = await awaitingReading(p.uid);
    await deliver("checkout.session.expired", { id: q.session, metadata: { reading_id: q.id } });
    expect((await row(q.id)).status).toBe("expired");
  });

  it("keeps the amount the reading was created with when the price changes before payment", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid, { amount: 700 });
    await admin`update price set amount_minor = 900, stripe_price_id = 'price_new' where product = 'ai_reading' and spread = 'three' and currency = 'sgd'`;
    await deliver("checkout.session.completed", completed(r, { amount_total: 700 }));
    expect(await row(r.id)).toMatchObject({ status: "picking", amount_minor: 700 });
  });

  it("refunds at once when the amount Stripe charged doesn't match the reading", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid, { amount: 700 });
    await deliver("checkout.session.completed", completed(r, { amount_total: 1 }));
    expect(await row(r.id)).toMatchObject({ status: "refunding", refund_reason: "amount_mismatch" });
    expect(steps(queue.sent)).toEqual([{ readingId: r.id, step: "refund", tries: 0 }]);
    expect((await admin`select 1 from draw_session where user_id = ${p.uid}`).length).toBe(0);
  });

  it("marks a refund done when Stripe confirms it", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    await deliver("checkout.session.completed", completed(r));
    await admin`update paid_reading set status = 'refunding', refund_reason = 'checks_failed' where id = ${r.id}`;
    await deliver("charge.refunded", { id: "ch_1", payment_intent: `pi_${r.id.slice(0, 8)}`, refunds: { data: [{ id: "re_9" }] } });
    expect(await row(r.id)).toMatchObject({ status: "refunded", refund_reason: "checks_failed" });
  });
});

describe("GET /api/ask/:id", () => {
  it("confirms from Stripe when the person is back and the webhook hasn't come, at most every 10 seconds", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    stripe = fakeStripe({ [`GET /v1/checkout/sessions/${r.session}`]: () => ({ json: completed(r) }) });
    const first = (await (await view(r.id, p.cookie)).json()) as { status: string; reading?: { decks: unknown[] } };
    expect(first.status).toBe("picking");
    expect(first.reading?.decks).toHaveLength(2);
    expect(stripe.calls.filter((c) => c.method === "GET")).toHaveLength(1);
    // Not yet paid at Stripe: asked once, then not again within 10 seconds.
    const q = await awaitingReading(p.uid);
    stripe = fakeStripe({ [`GET /v1/checkout/sessions/${q.session}`]: () => ({ json: { id: q.session, payment_status: "unpaid" } }) });
    expect(((await (await view(q.id, p.cookie)).json()) as { status: string }).status).toBe("awaiting_payment");
    await view(q.id, p.cookie);
    expect(stripe.calls).toHaveLength(1);
    now += 11_000;
    await view(q.id, p.cookie);
    expect(stripe.calls).toHaveLength(2);
  });

  it("shows a paid reading only to its owner", async () => {
    const p = await person();
    const other = await person();
    const r = await awaitingReading(p.uid);
    expect((await view(r.id, other.cookie)).status).toBe(404);
    expect((await view("not-a-uuid", p.cookie)).status).toBe(404);
    const mine = (await (await view(r.id, p.cookie)).json()) as Record<string, unknown>;
    expect(mine).toMatchObject({ id: r.id, status: "awaiting_payment", spread: "three", question: "What should I focus on?", currency: "sgd", amount: 700 });
  });
});
