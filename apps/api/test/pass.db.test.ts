import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, paidEnv, stripeSignature } from "./paid-fixtures";

// Numbers Part B1: the Daily pass. It opens the full Numbers view only once Stripe says it's paid, and the server
// checks it on every call.
let clock = Date.parse("2026-12-09T08:00:00Z"); // 16:00 on 9 Dec in Singapore
let paidSessions = new Set<string>();
const stripe = fakeStripe({
  "GET /v1/checkout/sessions/": (_b, path) => {
    const id = path.split("/")[4]!;
    return { json: { id, url: `http://127.0.0.1:8798/pay/${id}`, payment_status: paidSessions.has(id) ? "paid" : "unpaid", amount_total: 1200, currency: "sgd", payment_intent: `pi_${id}` } };
  }
});
const app = createApp({ db: () => http, fetch: stripe.fetch, now: () => clock });
const e = paidEnv(fakeQueue(), { NUMBERS_DATA_KEY: "fedcba9876543210".repeat(4), NUMBERS_SEED_KEY: "numbers-test-seed-0123456789abcdef" });
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, value: unknown) => admin`insert into app_setting (key, value) values (${key}, ${JSON.stringify(value)}::jsonb) on conflict (key) do update set value = excluded.value`;
const webhook = async (type: string, object: Record<string, unknown>) => {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, livemode: true, data: { object } });
  return app.request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload, Math.floor(clock / 1000)) }, body: payload }, e);
};
const passRow = async (uid: string) => (await admin<{ id: string; status: string; starts_on: string | null; ends_on: string | null; stripe_session_id: string }[]>`select id, status, starts_on::text, ends_on::text, stripe_session_id from daily_pass where user_id = ${uid} order by created_at desc, ends_on desc nulls first limit 1`)[0]!;

/** A signed-in person with Numbers details saved. */
async function withProfile() {
  const p = await person();
  expect((await call("PUT", "/api/numbers/me", p.cookie, { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true, understood: true })).status).toBe(200);
  return p;
}

/** Buys a pass through checkout and a paid webhook; returns the row. */
async function buy(uid: string, cookie: string, days: 14 | 30, amount = days === 14 ? 1200 : 2200) {
  const out = await json(await call("POST", "/api/pass/checkout", cookie, { days }));
  expect(out.outcome).toBe("checkout");
  const r = await passRow(uid);
  expect((await webhook("checkout.session.completed", { id: r.stripe_session_id, payment_status: "paid", amount_total: amount, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { pass_id: r.id } })).status).toBe(200);
  return passRow(uid);
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await setting("numbers_enabled", true);
  await setting("stripe_mode", "live");
  for (const [spread, sgd, usd] of [["d14", 1200, 900], ["d30", 2200, 1600]] as const)
    await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('daily_pass', ${spread}, 'sgd', 'live', ${sgd}, ${`price_sgd_${spread}`}), ('daily_pass', ${spread}, 'usd', 'live', ${usd}, ${`price_usd_${spread}`})`;
});
afterAll(closeAll);

describe("Daily pass", () => {
  it("offers both lengths in the person's currency and keeps the lists shut without a pass", async () => {
    const p = await withProfile();
    expect(await json(await call("GET", "/api/pass", p.cookie))).toEqual({ active: null, currency: "sgd", prices: { 14: 1200, 30: 2200 }, state: "open" });
    const full = await call("GET", "/api/numbers/today/full", p.cookie);
    expect(full.status).toBe(402);
    expect(full.headers.get("cache-control")).toBe("no-store");
  });

  it("opens a checkout named only by pass_id, reuses it, and opens nothing until Stripe says paid", async () => {
    const p = await withProfile();
    const a = await json(await call("POST", "/api/pass/checkout", p.cookie, { days: 14 }));
    const b = await json(await call("POST", "/api/pass/checkout", p.cookie, { days: 14 }));
    expect(b.url).toBe(a.url);
    const made = stripe.calls.filter((c) => c.method === "POST" && c.path === "/v1/checkout/sessions").at(-1)!;
    expect(made.body.get("metadata[pass_id]")).toBe((await passRow(p.uid)).id);
    expect(made.body.get("client_reference_id")).toBeNull();
    expect(made.body.get("line_items[0][price]")).toBe("price_sgd_d14");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 7 })).status).toBe(400);
  });

  it("starts today once paid, opens the full view, and a repeat event changes nothing", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14);
    expect(r).toMatchObject({ status: "paid", starts_on: "2026-12-09", ends_on: "2026-12-22" });
    const full = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    expect(full.pass).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
    expect(full.fourDigit).toHaveLength(5);
    expect(full.sets).toHaveLength(5);
    expect(full.week).toHaveLength(7);
    // Stripe sends the same completion again (a new event id): nothing moves.
    await webhook("checkout.session.completed", { id: r.stripe_session_id, payment_status: "paid", amount_total: 1200, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { pass_id: r.id } });
    expect(await passRow(p.uid)).toEqual(r);
    // A second pass while one runs starts the day after it ends.
    const r2 = await buy(p.uid, p.cookie, 30);
    expect(r2).toMatchObject({ starts_on: "2026-12-23", ends_on: "2027-01-21" });
    expect((await json(await call("GET", "/api/pass", p.cookie))).active).toEqual({ endsOn: "2027-01-21", daysLeft: 44 });
    // Download my data lists both, without Stripe's ids.
    const exported = await json(await app.request("/api/export?part=passes", { headers: { cookie: p.cookie, "sec-fetch-site": "same-origin" } }, e));
    expect(exported.rows.map((x: { days: number; endsOn: string }) => [x.days, x.endsOn])).toEqual([[14, "2026-12-22"], [30, "2027-01-21"]]);
    expect(JSON.stringify(exported)).not.toContain("cs_");
  });

  it("refunds a wrong amount at once and never opens it", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14, 1);
    expect(r.status).toBe("refunding");
    expect(stripe.calls.some((c) => c.path === "/v1/refunds" && c.body.get("payment_intent") === `pi_${r.id}`)).toBe(true);
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
  });

  it("ends on a full refund in Stripe, not on a partial one", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14);
    await webhook("charge.refunded", { payment_intent: `pi_${r.id}`, refunded: false, refunds: { data: [{ id: "re_part" }] } });
    expect((await passRow(p.uid)).status).toBe("paid");
    await webhook("charge.refunded", { payment_intent: `pi_${r.id}`, refunded: true, refunds: { data: [{ id: "re_full" }] } });
    expect((await passRow(p.uid)).status).toBe("refunded");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
  });

  it("asks Stripe directly when the person comes back before the webhook", async () => {
    const p = await withProfile();
    await call("POST", "/api/pass/checkout", p.cookie, { days: 14 });
    const r = await passRow(p.uid);
    paidSessions = new Set([r.stripe_session_id]);
    expect((await json(await call("GET", "/api/pass?back=1", p.cookie))).active).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
  });

  it("ends after its last day in the person's time zone", async () => {
    const p = await withProfile();
    await buy(p.uid, p.cookie, 14);
    const at = clock;
    clock = Date.parse("2026-12-22T15:59:00Z"); // 23:59 on 22 Dec in Singapore
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(200);
    clock = Date.parse("2026-12-22T16:00:00Z");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
    clock = at;
  });

  it("needs a confirmed email, since Stripe sends the receipt there", async () => {
    const p = await withProfile();
    await admin`update "user" set email_verified = false where id = ${p.uid}`;
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(403);
  });

  it("sells only to staff in test mode, and nothing while Numbers is off", async () => {
    const p = await withProfile();
    await setting("stripe_mode", "test");
    expect((await json(await call("GET", "/api/pass", p.cookie))).state).toBe("paused");
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(409);
    await setting("stripe_mode", "live");
    await setting("numbers_enabled", false);
    expect((await call("GET", "/api/pass", p.cookie)).status).toBe(404);
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(404);
    await setting("numbers_enabled", true);
  });
});
