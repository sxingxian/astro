import { resetAndMigrate } from "@astro/db/testing";
import { DAY_LEAN_ON } from "@astro/meanings/ziwei-day";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, paidEnv, stripeSignature } from "./paid-fixtures";

// Zi Wei Part C1: the daily insight on the Chart tab. It sells the same Daily pass as Numbers (Numbers Part B1) and
// hands out the day's Lean on lines only while one runs.
const clock = Date.parse("2026-12-10T04:00:00Z");
const stripe = fakeStripe();
const app = createApp({ db: () => http, fetch: stripe.fetch, now: () => clock });
const e = paidEnv(fakeQueue(), { ZIWEI_DATA_KEY: "0123456789abcdef".repeat(4) });
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, value: unknown) => admin`insert into app_setting (key, value) values (${key}, ${JSON.stringify(value)}::jsonb) on conflict (key) do update set value = excluded.value`;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await setting("ziwei_enabled", true);
  await setting("numbers_enabled", false);
  await setting("stripe_mode", "live");
  for (const [spread, amount] of [["d14", 1200], ["d30", 2200]] as const)
    await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('daily_pass', ${spread}, 'sgd', 'live', ${amount}, ${`price_pass_${spread}`})`;
});
afterAll(closeAll);

describe("Zi Wei daily insight", () => {
  it("sells the shared Daily pass from Chart (Numbers off), back to Chart, and opens the day's lines only while it runs", async () => {
    const p = await person();
    expect((await call("GET", "/api/ziwei/day", p.cookie)).status).toBe(402);
    expect(await json(await call("GET", "/api/ziwei/pass", p.cookie))).toMatchObject({ active: null, prices: { 14: 1200, 30: 2200 }, state: "open" });

    const out = await json(await call("POST", "/api/ziwei/pass/checkout", p.cookie, { days: 14 }));
    expect(out.outcome).toBe("checkout");
    const session = stripe.calls.find((c) => c.path === "/v1/checkout/sessions")!;
    expect(session.body.get("success_url")).toBe("http://127.0.0.1:8791/chart?pass=back");
    const [row] = await admin<{ id: string; stripe_session_id: string }[]>`select id, stripe_session_id from daily_pass where user_id = ${p.uid}`;
    const payload = JSON.stringify({ id: `evt_${row!.id}`, type: "checkout.session.completed", livemode: true, data: { object: { id: row!.stripe_session_id, payment_status: "paid", amount_total: 1200, currency: "sgd", payment_intent: `pi_${row!.id}`, metadata: { pass_id: row!.id } } } });
    expect((await app.request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload, Math.floor(clock / 1000)) }, body: payload }, e)).status).toBe(200);

    expect((await json(await call("GET", "/api/ziwei/pass", p.cookie))).active).toEqual({ endsOn: "2026-12-23", daysLeft: 14 });
    const day = await json(await call("GET", "/api/ziwei/day", p.cookie));
    expect(day).toEqual({ lines: DAY_LEAN_ON.en, endsOn: "2026-12-23" });

    // Not while Zi Wei is off; never signed out; the body is checked.
    expect((await call("POST", "/api/ziwei/pass/checkout", p.cookie, { days: 7 })).status).toBe(400);
    expect((await call("GET", "/api/ziwei/pass", "")).status).toBe(401);
    await setting("ziwei_enabled", false);
    expect((await call("GET", "/api/ziwei/day", p.cookie)).status).toBe(404);
    await setting("ziwei_enabled", true);
  });
});
