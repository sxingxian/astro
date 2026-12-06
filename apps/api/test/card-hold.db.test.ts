import { captureDue } from "@astro/app-core/paid/capture";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { performRefund } from "@astro/app-core/paid/refund";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, DRAFT, fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, PASS, seedPaidSetup, stripeSignature, STRIPE_URL } from "./paid-fixtures";

let queue = fakeQueue();
const mails: { to: string; subject: string }[] = [];
// Stripe's answers for a held card: held for 700 until charged or let go.
let piStatus = "requires_capture";
let stripe = fakeStripe();
const holdingStripe = () =>
  fakeStripe({
    "GET /v1/payment_intents/": (_b, url) => ({ json: { id: url.split("/")[3], status: piStatus, amount: 700, currency: "sgd" } }),
    "POST /v1/payment_intents/": (_b, url) => {
      if (url.endsWith("/capture")) return { json: { id: url.split("/")[3], status: "succeeded", amount: 700, currency: "sgd" } };
      return piStatus === "succeeded" ? { status: 400, json: { error: { type: "invalid_request_error", code: "payment_intent_unexpected_state" } } } : { json: { id: url.split("/")[3], status: "canceled", amount: 700, currency: "sgd" } };
    }
  });
const app = () => createApp({ db: () => http, fetch: stripe.fetch });
const deps = (): PipelineDeps => ({
  db: http,
  fetch: fakeAi({ writer: [{ text: DRAFT }], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] }).fetch,
  now: () => new Date(),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send: async (m) => void queue.sent.push(m),
  sendMany: async (ms) => void queue.sent.push(...ms),
  mail: async (m) => void mails.push({ to: m.to, subject: m.subject }),
  appUrl: env.APP_URL,
  stripeFor: () => ({ key: "rk_live_local", apiUrl: STRIPE_URL, fetch: stripe.fetch })
});
const row = async (id: string) => (await admin<{ status: string; held: boolean; captured_at: Date | null }[]>`select status, held, captured_at from paid_reading where id = ${id}`)[0]!;
const calls = (what: string) => stripe.calls.filter((c) => `${c.method} ${c.path}`.includes(what));

/** A held reading's checkout completing: Stripe reports it "unpaid" (held, not charged), with its payment. */
async function completeHeld(id: string, session: string) {
  const payload = JSON.stringify({ id: `evt_${id}`, type: "checkout.session.completed", data: { object: { id: session, status: "complete", payment_status: "unpaid", amount_total: 700, currency: "sgd", payment_intent: `pi_${id}`, metadata: { reading_id: id } } } });
  return app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);
beforeEach(async () => {
  queue = fakeQueue();
  mails.length = 0;
  piStatus = "requires_capture";
  stripe = holdingStripe();
  await seedPaidSetup();
});

describe("the card is held at checkout and charged only on delivery", () => {
  it("opens a card-only checkout that holds the payment", async () => {
    const p = await person();
    const res = await app().request(
      "/api/ask",
      { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie: p.cookie }, body: JSON.stringify({ question: "What should I focus on?", spread: "three" }) },
      paidEnv(queue)
    );
    expect(res.status).toBe(200);
    const body = calls("POST /v1/checkout/sessions")[0]!.body;
    expect(body.get("payment_intent_data[capture_method]")).toBe("manual");
    expect(body.get("allowed_payment_method_types[0]")).toBe("card");
    const [r] = await admin<{ held: boolean }[]>`select held from paid_reading where user_id = ${p.uid}`;
    expect(r?.held).toBe(true);
  });

  it("counts a held card as paid only after Stripe confirms the hold for the full amount", async () => {
    const p = await person();
    const ok = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true where id = ${ok.id}`;
    expect((await completeHeld(ok.id, ok.session)).status).toBe(200);
    expect((await row(ok.id)).status).toBe("picking");

    piStatus = "requires_payment_method"; // the card was never actually held
    const no = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true where id = ${no.id}`;
    await completeHeld(no.id, no.session);
    expect((await row(no.id)).status).toBe("awaiting_payment");
  });

  it("charges the held card when the AI reading is ready", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true where id = ${r.id}`;
    await completeHeld(r.id, r.session);
    const pick = (body: unknown) => app().request(`/api/ask/${r.id}/pick`, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie: p.cookie }, body: JSON.stringify(body) }, paidEnv(queue));
    await pick({ stage: "majors", positions: [0, 1, 2] });
    await pick({ stage: "minors", positions: [0, 1, 2] });
    expect(calls("/capture")).toHaveLength(0); // not charged while it's being written
    const d = deps();
    for (let i = 0; i < 10 && queue.sent.length; i++) {
      const m = queue.sent.shift() as StepMessage;
      if ("readingId" in m) await runStep(d, m);
    }
    const after = await row(r.id);
    expect(after.status).toBe("ready");
    expect(calls(`/v1/payment_intents/pi_${r.id}/capture`)).toHaveLength(1);
    expect(calls(`/v1/payment_intents/pi_${r.id}/capture`)[0]!.headers.get("idempotency-key")).toBe(`capture-${r.id}`);
    expect(after.captured_at).not.toBeNull();
  });

  it("a reading that fails before the charge lets the hold go: no refund, and the person is told nothing was taken", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true, status = 'refunding', refund_reason = 'no_service', paid_at = now(), payment_intent = ${`pi_${r.id}`} where id = ${r.id}`;
    await performRefund({ db: http, stripeFor: deps().stripeFor, mail: deps().mail, appUrl: env.APP_URL, now: () => new Date() }, r.id);
    expect(calls(`/v1/payment_intents/pi_${r.id}/cancel`)).toHaveLength(1);
    expect(calls("/v1/refunds")).toHaveLength(0);
    expect((await row(r.id)).status).toBe("refunded");
    expect(mails.map((m) => m.subject)).toEqual(["Your Astro reading: you weren't charged"]);
  });

  it("refunds the usual way if the card turns out to be charged already", async () => {
    piStatus = "succeeded";
    const p = await person();
    const r = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true, status = 'refunding', refund_reason = 'manual', paid_at = now(), payment_intent = ${`pi_${r.id}`} where id = ${r.id}`;
    await performRefund({ db: http, stripeFor: deps().stripeFor, mail: deps().mail, appUrl: env.APP_URL, now: () => new Date() }, r.id);
    expect(calls("/v1/refunds")).toHaveLength(1);
    expect((await row(r.id)).status).toBe("refunding"); // Stripe's webhook marks it refunded
  });

  it("the sweep charges delivered readings, and readings whose hold would run out, never an open checkout", async () => {
    const p = await person();
    const delivered = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true, status = 'ready', paid_at = now(), payment_intent = ${`pi_${delivered.id}`} where id = ${delivered.id}`;
    const old = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true, status = 'picking', paid_at = now() - interval '6 days 1 hour', payment_intent = ${`pi_${old.id}`} where id = ${old.id}`;
    const fresh = await awaitingReading(p.uid);
    await admin`update paid_reading set held = true, status = 'picking', paid_at = now(), payment_intent = ${`pi_${fresh.id}`} where id = ${fresh.id}`;
    const charged = await captureDue({ db: http, stripeFor: deps().stripeFor }, new Date());
    expect(charged).toBe(2);
    expect((await row(delivered.id)).captured_at).not.toBeNull();
    expect((await row(old.id)).captured_at).not.toBeNull();
    expect((await row(fresh.id)).captured_at).toBeNull();
    // Charging twice never happens: the next run finds nothing.
    expect(await captureDue({ db: http, stripeFor: deps().stripeFor }, new Date())).toBe(0);
  });
});
