import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import type { Mail } from "@astro/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getSetting } from "@astro/server";
import { listPrices, RANGE_MESSAGE, savePrices, setStripeMode, type PricingDeps } from "@/lib/pricing";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const admin = { id: "a1", role: "admin" as const, email: "admin@example.com" };
const mod = { id: "m1", role: "moderator" as const, email: "mod@example.com" };

/** A stand-in for Stripe's API: records each call, answers like Stripe, refuses prices when told to. */
function fakeStripe() {
  const calls: { path: string; body: string; key: string | null }[] = [];
  let n = 0;
  const state = { refusePrices: false };
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    calls.push({ path, body: String(init?.body ?? ""), key: new Headers(init?.headers).get("idempotency-key") });
    if (path === "/v1/prices" && state.refusePrices) return new Response(JSON.stringify({ error: { type: "invalid_request_error", code: "parameter_invalid" } }), { status: 400 });
    if (path === "/v1/products") return Response.json({ id: `prod_${++n}` });
    if (path === "/v1/prices") return Response.json({ id: `price_${++n}` });
    return Response.json({ id: path.split("/").pop() });
  }) as typeof globalThis.fetch;
  return { calls, state, cfg: { key: "rk_test", apiUrl: "http://stripe.test", fetch } };
}

let stripe = fakeStripe();
const mail: Mail[] = [];
const audits: { action: string; summary: unknown }[] = [];
const deps = (): PricingDeps => ({ stripeFor: (m) => (m === "test" ? stripe.cfg : { ...stripe.cfg, key: "rk_live_x" }), sendMail: async (m) => void mail.push(m), audit: async (e) => void audits.push(e) });

beforeAll(async () => {
  await resetAndMigrate(url);
  await db.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('a1', 'a', 'admin@example.com', true), ('m1', 'm', 'mod@example.com', true)`;
  await db.$client`insert into staff_role (user_id, role) values ('o1', 'owner'), ('a1', 'admin'), ('m1', 'moderator')`;
});
beforeEach(() => {
  stripe = fakeStripe();
  mail.length = 0;
  audits.length = 0;
});
afterAll(async () => {
  await db.$client.end();
});

const row = async (spread: "one" | "three", currency: "sgd" | "usd", mode: "test" | "live" = "test") => (await listPrices(db)).find((p) => p.product === "ai_reading" && p.spread === spread && p.currency === currency && p.mode === mode)!;

describe("savePrices", () => {
  it("lets only the owner change prices, with a fresh code, and syncs a new Stripe price before using it", async () => {
    await expect(savePrices(db, deps(), admin, [{ product: "ai_reading", spread: "one", currency: "sgd", mode: "test", amountMinor: 400 }], new Date())).rejects.toMatchObject({ status: 403 });
    await expect(savePrices(db, deps(), mod, [{ product: "ai_reading", spread: "one", currency: "sgd", mode: "test", amountMinor: 400 }], new Date())).rejects.toMatchObject({ status: 403 });
    expect(stripe.calls).toEqual([]);

    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "one", currency: "sgd", mode: "test", amountMinor: 400 }], new Date());
    expect(stripe.calls.map((c) => c.path)).toEqual(["/v1/products", "/v1/prices"]);
    expect(stripe.calls[1]!.body).toContain("unit_amount=400");
    expect(stripe.calls[1]!.body).toContain("currency=sgd");
    const first = await row("one", "sgd");
    expect(first).toMatchObject({ amountMinor: 400, pendingMinor: null, syncError: null, stripePriceId: "price_2" });

    // A second change reuses the Product, makes a new Price, then archives the old one.
    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "one", currency: "sgd", mode: "test", amountMinor: 500 }], new Date());
    expect(stripe.calls.slice(2).map((c) => c.path)).toEqual(["/v1/prices", "/v1/prices/price_2"]);
    expect(stripe.calls[3]!.body).toContain("active=false");
    expect(await row("one", "sgd")).toMatchObject({ amountMinor: 500, stripePriceId: "price_3" });
    expect(stripe.calls[0]!.body).toBe(`name=${encodeURIComponent("Astro AI reading · One card")}`);

    // The other currency for the same spread shares its Product.
    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "one", currency: "usd", mode: "test", amountMinor: 300 }], new Date());
    expect(stripe.calls.slice(4).map((c) => c.path)).toEqual(["/v1/prices"]);

    expect(audits.map((a) => a.action)).toEqual(["pricing.change", "pricing.change", "pricing.change"]);
    expect(audits[1]!.summary).toMatchObject({ product: "ai_reading", spread: "one", currency: "sgd", from: 400, to: 500 });
    expect(mail.map((m) => m.to)).toEqual(["owner@example.com", "owner@example.com", "owner@example.com"]);
    expect(mail[1]!.text).toContain("S$ 4.00");
    expect(mail[1]!.text).toContain("S$ 5.00");
  });

  it("sends the owner one email for a save that changes several prices", async () => {
    const changes = (["sgd", "usd"] as const).map((currency) => ({ product: "challenge" as const, spread: "one" as const, currency, mode: "test" as const, amountMinor: 750 }));
    expect(await savePrices(db, deps(), owner, changes, new Date())).toEqual({ saved: 2, failed: 0 });
    expect(audits.filter((a) => a.action === "pricing.change")).toHaveLength(2);
    expect(mail).toHaveLength(1);
    expect(mail[0]!.subject).toBe("Astro: 2 prices were changed");
    expect(mail[0]!.text).toContain("S$ 7.50");
    expect(mail[0]!.text).toContain("US$ 7.50");
  });

  it("keeps the old price selling and shows Not synced when Stripe refuses", async () => {
    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "three", currency: "usd", mode: "test", amountMinor: 900 }], new Date());
    const before = await row("three", "usd");
    stripe.state.refusePrices = true;
    const out = await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "three", currency: "usd", mode: "test", amountMinor: 1200 }], new Date());
    expect(out.failed).toBe(1);
    const after = await row("three", "usd");
    expect(after).toMatchObject({ amountMinor: 900, stripePriceId: before.stripePriceId, pendingMinor: 1200 });
    expect(after.syncError).toMatch(/400/);
    expect(stripe.calls.some((c) => c.path.startsWith("/v1/prices/"))).toBe(false);
    expect(audits.filter((a) => (a.summary as { to: number }).to === 1200)).toEqual([]);

    // Saving again once Stripe accepts clears the warning.
    stripe.state.refusePrices = false;
    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "three", currency: "usd", mode: "test", amountMinor: 1200 }], new Date());
    expect(await row("three", "usd")).toMatchObject({ amountMinor: 1200, pendingMinor: null, syncError: null });
  });

  it("rejects amounts under 0.50 or over 999,999.99 with Stripe's limits in the message", async () => {
    for (const amountMinor of [49, 100_000_000, 1.5]) {
      await expect(savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "one", currency: "usd", mode: "test", amountMinor }], new Date())).rejects.toMatchObject({ status: 400, code: "amount_range" });
    }
    expect(RANGE_MESSAGE).toContain("0.50");
    expect(RANGE_MESSAGE).toContain("999,999.99");
    expect(stripe.calls).toEqual([]);
  });

  it("refuses when Stripe isn't connected, so nothing is half saved", async () => {
    await expect(savePrices(db, { ...deps(), stripeFor: () => null }, owner, [{ product: "ai_reading", spread: "one", currency: "usd", mode: "test", amountMinor: 300 }], new Date())).rejects.toMatchObject({ status: 409, code: "stripe_not_connected" });
  });

  it("syncs challenge prices like reading prices, as their own Stripe product", async () => {
    await savePrices(db, deps(), owner, [{ product: "challenge", spread: "three", currency: "usd", mode: "test", amountMinor: 200 }], new Date());
    expect(stripe.calls.map((c) => c.path)).toEqual(["/v1/products", "/v1/prices"]);
    expect(decodeURIComponent(stripe.calls[0]!.body)).toContain("challenge");
    const p = (await listPrices(db)).find((x) => x.product === "challenge" && x.spread === "three" && x.currency === "usd" && x.mode === "test")!;
    expect(p).toMatchObject({ amountMinor: 200, stripePriceId: expect.stringMatching(/^price_/) });
  });

  it("lists every product, spread and currency, unset ones included", async () => {
    const all = await listPrices(db);
    expect(all).toHaveLength(68);
    expect(all.filter((p) => p.product === "daily_pass").map((p) => p.spread)).toEqual(["d14", "d14", "d30", "d30", "d14", "d14", "d30", "d30"]);
    expect(all.find((p) => p.product === "reader_reading" && p.spread === "one" && p.currency === "sgd" && p.mode === "live")?.amountMinor).toBeNull();
    // Zi Wei reader readings (Part D2): their own four prices (with the whole chart, Part 4), in both currencies and modes.
    expect(all.filter((p) => p.product === "ziwei_reader")).toHaveLength(16);
    expect(all.filter((p) => p.spread === "chart").map((p) => p.product)).toEqual(expect.arrayContaining(["ziwei_ai", "ziwei_reader"]));
    // Together (Part 7) is AI only for now.
    expect(new Set(all.filter((p) => p.spread === "pair").map((p) => p.product))).toEqual(new Set(["ziwei_ai"]));
  });

  it("keeps test and live prices apart, each synced with its own mode's key", async () => {
    await savePrices(db, deps(), owner, [{ product: "ai_reading", spread: "one", currency: "sgd", mode: "live", amountMinor: 450 }], new Date());
    expect(stripe.calls.every((c) => c.key?.includes("live"))).toBe(true);
    expect(await row("one", "sgd", "live")).toMatchObject({ amountMinor: 450, syncError: null });
    expect((await row("one", "sgd", "test")).amountMinor).not.toBe(450);
    expect(audits.at(-1)!.summary).toMatchObject({ mode: "live", to: 450 });
  });
});

describe("setStripeMode", () => {
  const live = (spread: "one" | "three", currency: "sgd" | "usd", amountMinor: number) => ({ product: "ai_reading" as const, spread, currency, mode: "live" as const, amountMinor });

  it("goes live only for the owner, only once every live AI price is synced, and is audited and emailed", async () => {
    await expect(setStripeMode(db, deps(), admin, "live", new Date())).rejects.toMatchObject({ status: 403 });
    await db.$client`delete from price where mode = 'live'`;
    await expect(setStripeMode(db, deps(), owner, "live", new Date())).rejects.toMatchObject({ status: 409, code: "live_prices_missing" });
    await savePrices(db, deps(), owner, [live("one", "sgd", 400), live("one", "usd", 300), live("three", "sgd", 700), live("three", "usd", 500)], new Date());
    await expect(setStripeMode(db, { ...deps(), stripeFor: (m) => (m === "live" ? null : stripe.cfg) }, owner, "live", new Date())).rejects.toMatchObject({ status: 409, code: "stripe_not_connected" });
    audits.length = 0;
    mail.length = 0;
    await setStripeMode(db, deps(), owner, "live", new Date());
    expect(await getSetting(db, "stripe_mode")).toBe("live");
    expect(audits).toEqual([expect.objectContaining({ action: "settings.change", summary: { setting: "stripe_mode", value: "live" } })]);
    expect(mail[0]!.text).toContain("Test");
    expect(mail[0]!.text).toContain("Live");

    // Back to test is always allowed.
    await setStripeMode(db, deps(), owner, "test", new Date());
    expect(await getSetting(db, "stripe_mode")).toBe("test");
  });
});
