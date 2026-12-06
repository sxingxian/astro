import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { checkEnv } from "../src/env";
import { createApp, pipelineDeps } from "../src/index";
import { handleQueue } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, seedPaidSetup, stripeSignature, TEST_WEBHOOK_SECRET, WEBHOOK_SECRET } from "./paid-fixtures";

// Stripe's test and live modes (owner's ruling, 29 Nov): the portal picks one; in test mode only staff can buy.

const NOW = Date.parse("2026-11-29T02:00:00Z");
let stripe = fakeStripe();
let queue = fakeQueue();
const app = () => createApp({ db: () => http, fetch: stripe.fetch, now: () => NOW });
const call = (path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
  app().request(
    path,
    { method: init.method ?? "GET", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", ...(init.cookie ? { cookie: init.cookie } : {}) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) },
    paidEnv(queue)
  );
const options = async (cookie: string) => (await (await call("/api/ask/options", { cookie })).json()) as { state: string; mode: string; prices: { one: number | null } };
const keyUsed = () => stripe.calls.at(-1)?.headers.get("authorization");
async function staff(uid: string) {
  await admin`insert into staff_role (user_id, role) values (${uid}, 'moderator')`;
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  await seedPaidSetup({ mode: "test" });
});
afterAll(closeAll);

describe("test mode", () => {
  it("sells only to staff, at the test prices, with the test key, and records the reading as test", async () => {
    const member = await person();
    expect(await options(member.cookie)).toMatchObject({ state: "paused", mode: "test" });
    expect((await call("/api/ask", { method: "POST", cookie: member.cookie, body: { question: "What should I focus on?", spread: "one" } })).status).toBe(422);
    expect(stripe.calls).toEqual([]);

    const mod = await person();
    await staff(mod.uid);
    expect(await options(mod.cookie)).toMatchObject({ state: "open", mode: "test", prices: { one: 400 } });
    expect((await call("/api/ask", { method: "POST", cookie: mod.cookie, body: { question: "What should I focus on?", spread: "one" } })).status).toBe(200);
    expect(keyUsed()).toBe("Bearer rk_test_local");
    expect(stripe.calls.at(-1)?.body.get("line_items[0][price]")).toBe("price_sgd_one_test");
    const [row] = await admin<{ stripe_mode: string }[]>`select stripe_mode from paid_reading where user_id = ${mod.uid}`;
    expect(row?.stripe_mode).toBe("test");
  });
});

describe("live mode", () => {
  it("sells to everyone with the live key and live prices", async () => {
    await seedPaidSetup({ mode: "live" });
    const member = await person();
    expect(await options(member.cookie)).toMatchObject({ state: "open", mode: "live" });
    expect((await call("/api/ask", { method: "POST", cookie: member.cookie, body: { question: "What should I focus on?", spread: "three" } })).status).toBe(200);
    expect(keyUsed()).toBe("Bearer rk_live_local");
    expect(stripe.calls.at(-1)?.body.get("line_items[0][price]")).toBe("price_sgd_three");
  });

  it("is paused when live keys aren't set, even with live prices", async () => {
    await seedPaidSetup({ mode: "live" });
    const member = await person();
    const res = await app().request("/api/ask/options", { headers: { "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie: member.cookie } }, paidEnv(queue, { STRIPE_LIVE_SECRET_KEY: undefined, STRIPE_LIVE_WEBHOOK_SECRET: undefined }));
    const body = await res.json();
    expect(body).toMatchObject({ state: "paused" });
    expect(body).not.toHaveProperty("checks"); // customers never see why
  });

  it("tells staff, and only staff, what's missing while paused", async () => {
    await seedPaidSetup({ mode: "live" });
    const env = paidEnv(queue, { STRIPE_LIVE_WEBHOOK_SECRET: undefined });
    const get = async (cookie: string, kind = "") => (await app().request(`/api/ask/options${kind}`, { headers: { "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie } }, env)).json();
    const member = await person();
    expect(await get(member.cookie)).not.toHaveProperty("checks");
    const owner = await person();
    await staff(owner.uid);
    expect(await get(owner.cookie)).toMatchObject({ state: "paused", checks: [{ id: "mode", ok: true }, { id: "keys", ok: false }, { id: "prices", ok: true }, { id: "on_sale", ok: true }, { id: "ai", ok: true }, { id: "safety", ok: true }, { id: "cap", ok: true, spent: 0, cap: 20000000 }] });
    expect(await get(owner.cookie, "?kind=reader")).toMatchObject({ state: "paused", checks: expect.arrayContaining([{ id: "keys", ok: false }, { id: "readers", ok: false }]) });
    // Once it's open, nobody is sent the list.
    const open = await (await app().request("/api/ask/options", { headers: { "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie: owner.cookie } }, paidEnv(queue))).json();
    expect(open).toMatchObject({ state: "open" });
    expect(open).not.toHaveProperty("checks");
  });
});

describe("each reading keeps its own mode", () => {
  const webhook = async (event: Record<string, unknown>, secret: string) => {
    const payload = JSON.stringify(event);
    return app().request("/api/stripe/webhook", { method: "POST", headers: { "content-type": "application/json", "stripe-signature": await stripeSignature(payload, Math.floor(NOW / 1000), secret) }, body: payload }, paidEnv(queue));
  };
  const completed = (id: string, session: string, livemode: boolean) => ({ id: `evt_${crypto.randomUUID()}`, type: "checkout.session.completed", livemode, data: { object: { id: session, payment_status: "paid", amount_total: 700, currency: "sgd", payment_intent: "pi_x", metadata: { reading_id: id } } } });

  it("a test payment never pays a live reading, and a test-signed event claiming to be live is refused", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid, { mode: "live" });
    expect((await webhook(completed(r.id, r.session, false), TEST_WEBHOOK_SECRET)).status).toBe(200);
    expect((await admin<{ status: string }[]>`select status from paid_reading where id = ${r.id}`)[0]?.status).toBe("awaiting_payment");
    expect((await webhook(completed(r.id, r.session, true), TEST_WEBHOOK_SECRET)).status).toBe(400);
    expect((await webhook(completed(r.id, r.session, true), WEBHOOK_SECRET)).status).toBe(200);
    expect((await admin<{ status: string }[]>`select status from paid_reading where id = ${r.id}`)[0]?.status).toBe("picking");
  });

  it("refunds a test reading with the test key after the site has gone live", async () => {
    await seedPaidSetup({ mode: "live" });
    const p = await person();
    const r = await awaitingReading(p.uid, { mode: "test", status: "refunding" });
    await admin`update paid_reading set payment_intent = 'pi_t', refund_reason = 'manual' where id = ${r.id}`;
    const deps = pipelineDeps(paidEnv(queue) as never, stripe.fetch)!;
    await handleQueue({ messages: [{ body: { readingId: r.id, step: "refund", tries: 0 }, ack: () => undefined, retry: () => undefined }] } as never, deps);
    const refund = stripe.calls.find((c) => c.path === "/v1/refunds");
    expect(refund?.headers.get("authorization")).toBe("Bearer rk_test_local");
  });
});

describe("keys", () => {
  it("counts the first version's single key as the mode its prefix says, and never takes a live key as test", () => {
    const legacy = checkEnv({ ...paidEnv(queue), STRIPE_TEST_SECRET_KEY: undefined, STRIPE_TEST_WEBHOOK_SECRET: undefined, STRIPE_LIVE_SECRET_KEY: undefined, STRIPE_LIVE_WEBHOOK_SECRET: undefined, STRIPE_SECRET_KEY: "rk_test_old", STRIPE_WEBHOOK_SECRET: "whsec_old" } as never);
    expect(Object.keys(legacy?.paid?.stripe ?? {})).toEqual(["test"]);
    const swapped = checkEnv({ ...paidEnv(queue), STRIPE_TEST_SECRET_KEY: "rk_live_oops", STRIPE_LIVE_SECRET_KEY: undefined } as never);
    expect(swapped?.paid?.stripe.test).toBeUndefined();
  });
});
