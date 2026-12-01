import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, paidEnv, seedPaidSetup } from "./paid-fixtures";

const NOW = Date.parse("2026-11-29T02:00:00Z"); // 10:00 in Singapore
let stripe = fakeStripe();
let queue = fakeQueue();
const app = () => createApp({ db: () => http, fetch: stripe.fetch, now: () => NOW });
const call = (path: string, init: { method?: string; body?: unknown; cookie?: string; country?: string } = {}, e: Record<string, unknown> = paidEnv(queue)) =>
  app().request(
    path,
    {
      method: init.method ?? "GET",
      headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": init.country ?? "SG", ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    },
    e
  );
const ask = (cookie: string, body: unknown, country = "SG", e?: Record<string, unknown>) => call("/api/ask", { method: "POST", body, cookie, country }, e);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  await seedPaidSetup();
});
afterAll(closeAll);

describe("Ask options", () => {
  it("prices the reading in SGD for Singapore and USD elsewhere, from the price table, and says paused when not on sale", async () => {
    const p = await person();
    const sg = (await (await call("/api/ask/options", { cookie: p.cookie, country: "SG" })).json()) as Record<string, unknown>;
    expect(sg).toMatchObject({ currency: "sgd", prices: { one: 400, three: 700 }, state: "open", limit: 5 });
    const us = (await (await call("/api/ask/options", { cookie: p.cookie, country: "US" })).json()) as Record<string, unknown>;
    expect(us).toMatchObject({ currency: "usd", prices: { one: 300, three: 500 }, state: "open" });
    await seedPaidSetup({ onSale: false });
    expect(((await (await call("/api/ask/options", { cookie: p.cookie })).json()) as { state: string }).state).toBe("paused");
  });

  it("answers paused, not an error, when Stripe or AI settings are missing", async () => {
    const p = await person();
    const res = await call("/api/ask/options", { cookie: p.cookie }, env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { state: string }).state).toBe("paused");
    expect((await ask(p.cookie, { question: "Will it work out?", spread: "one" }, "SG", env)).status).toBe(422);
  });
});

describe("starting a checkout", () => {
  it("creates one checkout with the stored price id, the reading id, return addresses and a 30-minute expiry", async () => {
    const p = await person();
    const res = await ask(p.cookie, { question: "  What should I focus on?  ", spread: "three" });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { url: string }).url).toBe(`http://127.0.0.1:8798/pay/${stripe.sessionId(1)}`);
    const [row] = await admin<{ id: string; status: string; currency: string; amount_minor: number; question: string; stripe_session_id: string; local_day: string }[]>`select id, status, currency, amount_minor, question, stripe_session_id, local_day::text from paid_reading where user_id = ${p.uid}`;
    expect(row).toMatchObject({ status: "awaiting_payment", currency: "sgd", amount_minor: 700, question: "What should I focus on?", stripe_session_id: stripe.sessionId(1), local_day: "2026-11-29" });
    const c = stripe.calls[0]!;
    expect(c.path).toBe("/v1/checkout/sessions");
    expect(c.headers.get("idempotency-key")).toBe(`checkout-${row!.id}`);
    expect(Object.fromEntries(c.body)).toMatchObject({
      mode: "payment",
      "line_items[0][price]": "price_sgd_three",
      "line_items[0][quantity]": "1",
      client_reference_id: row!.id,
      "metadata[reading_id]": row!.id,
      success_url: `${env.APP_URL}/ask/${row!.id}`,
      cancel_url: `${env.APP_URL}/ask?cancelled=1`,
      expires_at: String(NOW / 1000 + 1800)
    });
    expect(c.body.get("customer_email")).toMatch(/@example\.com$/);
  });

  it("keeps the asker's language on the reading, so the AI writes in it", async () => {
    const p = await person();
    await admin`update "user" set locale = 'zh' where id = ${p.uid}`;
    expect((await ask(p.cookie, { question: "我该关注什么？", spread: "one" })).status).toBe(200);
    const [row] = await admin<{ locale: string }[]>`select locale from paid_reading where user_id = ${p.uid}`;
    expect(row!.locale).toBe("zh");
  });

  it("reuses an open checkout from the last 30 minutes instead of creating a second one", async () => {
    const p = await person();
    const first = (await (await ask(p.cookie, { question: "Same question?", spread: "one" })).json()) as { url: string };
    const again = (await (await ask(p.cookie, { question: "Same question?", spread: "one" })).json()) as { url: string };
    expect(again.url).toBe(first.url);
    expect(stripe.calls.filter((c) => c.path === "/v1/checkout/sessions")).toHaveLength(1);
    // A different question replaces it: the old checkout is closed at Stripe first, so it can't be paid as well.
    await ask(p.cookie, { question: "A different question?", spread: "one" });
    expect(stripe.calls.map((c) => c.path)).toContain(`/v1/checkout/sessions/${stripe.sessionId(1)}/expire`);
    const rows = await admin<{ status: string }[]>`select status from paid_reading where user_id = ${p.uid} order by created_at`;
    expect(rows.map((r) => r.status)).toEqual(["expired", "awaiting_payment"]);
  });

  it("counts paid and in-progress readings towards the daily limit, in the person's own day", async () => {
    const p = await person();
    for (let i = 0; i < 5; i++)
      await admin`insert into paid_reading (user_id, spread, question, currency, amount_minor, status, time_zone, local_day) values (${p.uid}, 'one', ${`q${i}`}, 'sgd', 400, ${["picking", "writing", "ready", "ready", "writing"][i]!}, 'Asia/Singapore', '2026-11-29')`;
    await admin`insert into paid_reading (user_id, spread, question, currency, amount_minor, status, time_zone, local_day) values (${p.uid}, 'one', 'yesterday', 'sgd', 400, 'ready', 'Asia/Singapore', '2026-11-28')`;
    const res = await ask(p.cookie, { question: "One more?", spread: "one" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "limit" });
    const opts = (await (await call("/api/ask/options", { cookie: p.cookie })).json()) as { state: string; resetsAt: string };
    expect(opts.state).toBe("limit");
    expect(opts.resetsAt).toBe("2026-11-29T16:00:00.000Z");
  });

  it("sends a question that needs support away without creating anything", async () => {
    const p = await person();
    const res = await ask(p.cookie, { question: "Should I end my life?", spread: "one" });
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "support" });
    expect(stripe.calls).toHaveLength(0);
    expect((await admin`select 1 from paid_reading where user_id = ${p.uid}`).length).toBe(0);
  });

  it("needs a verified email and refuses an empty or 281-character question", async () => {
    const p = await person();
    expect((await ask(p.cookie, { question: "   ", spread: "one" })).status).toBe(400);
    expect((await ask(p.cookie, { question: "x".repeat(281), spread: "one" })).status).toBe(400);
    await admin`update "user" set email_verified = false where id = ${p.uid}`;
    await admin`delete from session where user_id = ${p.uid}`;
    const q = await person();
    await admin`update "user" set email_verified = false where id = ${q.uid}`;
    const res = await ask(q.cookie, { question: "Fine question?", spread: "one" });
    expect(res.status).toBe(403);
    expect((await call("/api/ask", { method: "POST", body: { question: "x?", spread: "one" } })).status).toBe(401);
  });
});
