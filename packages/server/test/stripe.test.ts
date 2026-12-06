import { describe, expect, it, vi } from "vitest";
import { createCheckoutSession, formEncode, stripe, StripeError, verifyWebhook } from "../src/stripe";

const SECRET = "whsec_test_secret";
const enc = new TextEncoder();
async function sign(payload: string, t: number, secret = SECRET) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
  return [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const event = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", data: { object: { id: "cs_1" } } });

describe("formEncode", () => {
  it("encodes nested params the way Stripe reads them", () => {
    expect(formEncode({ line_items: [{ price: "p_1", quantity: 1 }], metadata: { reading_id: "r" } })).toBe("line_items[0][price]=p_1&line_items[0][quantity]=1&metadata[reading_id]=r");
    expect(formEncode({ success_url: "https://a.b/ask/1?x=1&y=2", skip: undefined, flag: true })).toBe("success_url=https%3A%2F%2Fa.b%2Fask%2F1%3Fx%3D1%26y%3D2&flag=true");
  });
});

describe("stripe client", () => {
  it("sends the key as a Bearer header and the idempotency key as Idempotency-Key, never in the address", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "cs_1", url: "https://checkout" }), { status: 200 }));
    const out = await createCheckoutSession({ key: "rk_test_abc", fetch }, { mode: "payment" }, "checkout-r1");
    expect(out).toEqual({ id: "cs_1", url: "https://checkout" });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(url).not.toContain("rk_test_abc");
    const h = init.headers as Record<string, string>;
    expect(h.authorization).toBe("Bearer rk_test_abc");
    expect(h["idempotency-key"]).toBe("checkout-r1");
    // Pinned, so the account's default API version can't change what a request means.
    expect(h["stripe-version"]).toBe("2026-09-30.endive");
    expect(h["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(init.redirect).toBe("manual");
    expect(init.body).toBe("mode=payment");
  });

  it("uses a local address only when given one", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    await stripe({ key: "k", apiUrl: "http://127.0.0.1:8798/", fetch }).get("/v1/checkout/sessions/cs_1");
    expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe("http://127.0.0.1:8798/v1/checkout/sessions/cs_1");
  });

  it("turns a Stripe error into StripeError without the key in its message", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such key rk_live_secret" } }), { status: 404 }));
    const err = await stripe({ key: "rk_live_secret", fetch })
      .get("/v1/refunds/x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StripeError);
    expect(err).toMatchObject({ status: 404, code: "resource_missing", type: "invalid_request_error" });
    expect(String((err as Error).message)).not.toContain("rk_live_secret");
  });
});

describe("verifyWebhook", () => {
  it("accepts a correctly signed event within 5 minutes, with any of several v1 signatures", async () => {
    const t = 1_800_000_000;
    const good = await sign(event, t);
    const out = await verifyWebhook(event, `t=${t},v1=${"0".repeat(64)},v1=${good}`, SECRET, t + 299);
    expect(out).toMatchObject({ id: "evt_1", type: "checkout.session.completed", data: { object: { id: "cs_1" } } });
  });

  it("refuses a wrong signature, a missing header, a timestamp over 5 minutes old, and a body that isn't JSON", async () => {
    const t = 1_800_000_000;
    expect(await verifyWebhook(event, `t=${t},v1=${await sign(event, t, "other")}`, SECRET, t)).toBeNull();
    expect(await verifyWebhook(event, null, SECRET, t)).toBeNull();
    expect(await verifyWebhook(event, `t=${t},v1=${await sign(event, t)}`, SECRET, t + 301)).toBeNull();
    expect(await verifyWebhook("not json", `t=${t},v1=${await sign("not json", t)}`, SECRET, t)).toBeNull();
    expect(await verifyWebhook(event, `v1=${await sign(event, t)}`, SECRET, t)).toBeNull();
  });
});
