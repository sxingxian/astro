/**
 * A small Stripe client over fetch (no SDK: it keeps the Workers' bundles and start-up inside the free plan), and the
 * webhook signature check. Keys go in a header, never in an address; messages never include the key.
 */
export interface StripeConfig {
  key: string;
  /** Defaults to Stripe. A local address only in tests (callers allow it only on a local APP_URL). */
  apiUrl?: string;
  fetch?: typeof fetch;
}

/**
 * The Stripe API version every request is written for. Pinned, so a change to the account's default version (Stripe
 * moves new accounts to the newest) can't change what a request means. Moving it is a code change, tested first.
 */
export const STRIPE_VERSION = "2026-09-30.endive";

export class StripeError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly type?: string
  ) {
    super(`Stripe ${status}${code ? ` ${code}` : ""}`);
    this.name = "StripeError";
  }
}

/** Stripe's form encoding: nested objects and arrays as a[b][0][c]=…; undefined values are left out. */
export function formEncode(obj: Record<string, unknown>): string {
  const out: string[] = [];
  const walk = (prefix: string, v: unknown) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(`${prefix}[${i}]`, x));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) walk(prefix ? `${prefix}[${k}]` : k, x);
    else out.push(`${prefix}=${encodeURIComponent(String(v))}`);
  };
  walk("", obj);
  return out.join("&");
}

export function stripe(cfg: StripeConfig) {
  const base = (cfg.apiUrl ?? "https://api.stripe.com").replace(/\/$/, "");
  const doFetch = cfg.fetch ?? fetch;
  async function call<T>(method: "GET" | "POST", path: string, params?: Record<string, unknown>, idempotencyKey?: string): Promise<T> {
    const headers: Record<string, string> = { authorization: `Bearer ${cfg.key}`, "stripe-version": STRIPE_VERSION };
    if (method === "POST") headers["content-type"] = "application/x-www-form-urlencoded";
    if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
    // Never follow a redirect: the key would go wherever it points.
    const res = await doFetch(`${base}${path}`, { method, headers, body: method === "POST" ? formEncode(params ?? {}) : undefined, redirect: "manual" });
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; type?: string } };
    if (!res.ok) throw new StripeError(res.status, body.error?.code, body.error?.type);
    return body as T;
  }
  return {
    post: <T>(path: string, params: Record<string, unknown>, idempotencyKey?: string) => call<T>("POST", path, params, idempotencyKey),
    get: <T>(path: string) => call<T>("GET", path)
  };
}

export interface CheckoutSession {
  id: string;
  url?: string | null;
  payment_status?: "paid" | "unpaid" | "no_payment_required";
  amount_total?: number | null;
  currency?: string | null;
  payment_intent?: string | null;
  metadata?: Record<string, string>;
}

export const createCheckoutSession = (cfg: StripeConfig, params: Record<string, unknown>, idempotencyKey: string) =>
  stripe(cfg).post<CheckoutSession>("/v1/checkout/sessions", params, idempotencyKey);
export const retrieveCheckoutSession = (cfg: StripeConfig, id: string) => stripe(cfg).get<CheckoutSession>(`/v1/checkout/sessions/${encodeURIComponent(id)}`);
/** Closes an unpaid checkout so it can't be paid any more (Stripe refuses if it was already completed). */
export const expireCheckoutSession = (cfg: StripeConfig, id: string) => stripe(cfg).post<CheckoutSession>(`/v1/checkout/sessions/${encodeURIComponent(id)}/expire`, {});
export const createRefund = (cfg: StripeConfig, paymentIntent: string, idempotencyKey: string, metadata: Record<string, string> = {}) =>
  stripe(cfg).post<{ id: string; status: string }>("/v1/refunds", { payment_intent: paymentIntent, metadata }, idempotencyKey);
/** A held card payment (capture_method manual): its state, charging it, or letting the hold go (no charge, no refund). */
export interface PaymentIntent {
  id: string;
  status: string;
  amount: number;
  currency: string;
}
export const retrievePaymentIntent = (cfg: StripeConfig, id: string) => stripe(cfg).get<PaymentIntent>(`/v1/payment_intents/${encodeURIComponent(id)}`);
export const capturePaymentIntent = (cfg: StripeConfig, id: string, idempotencyKey: string) => stripe(cfg).post<PaymentIntent>(`/v1/payment_intents/${encodeURIComponent(id)}/capture`, {}, idempotencyKey);
export const cancelPaymentIntent = (cfg: StripeConfig, id: string, idempotencyKey: string) => stripe(cfg).post<PaymentIntent>(`/v1/payment_intents/${encodeURIComponent(id)}/cancel`, {}, idempotencyKey);
export const createProduct = (cfg: StripeConfig, name: string, idempotencyKey: string) => stripe(cfg).post<{ id: string }>("/v1/products", { name }, idempotencyKey);
export const createPrice = (cfg: StripeConfig, p: { product: string; currency: string; unitAmount: number }, idempotencyKey: string) =>
  stripe(cfg).post<{ id: string }>("/v1/prices", { product: p.product, currency: p.currency, unit_amount: p.unitAmount }, idempotencyKey);
export const archivePrice = (cfg: StripeConfig, id: string) => stripe(cfg).post<{ id: string }>(`/v1/prices/${encodeURIComponent(id)}`, { active: false });

export interface StripeEvent {
  id: string;
  type: string;
  /** Stripe sets this on every event: true in live mode, false in test mode. */
  livemode?: boolean;
  data: { object: Record<string, unknown> };
}

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * The event, if `header` (Stripe-Signature) signs `rawBody` with `secret` within the tolerance; otherwise null.
 * Any of the listed v1 signatures may match (Stripe sends several while a secret is being rolled).
 */
export async function verifyWebhook(rawBody: string, header: string | null, secret: string, nowSeconds: number, toleranceSeconds = 300): Promise<StripeEvent | null> {
  if (!header) return null;
  const parts = header.split(",").map((p) => p.trim().split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k, v]) => k === "v1" && v).map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length || Math.abs(nowSeconds - t) > toleranceSeconds) return null;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`)));
  if (!sigs.some((s) => sameHex(s, expected))) return null;
  try {
    const e = JSON.parse(rawBody) as StripeEvent;
    return typeof e?.id === "string" && typeof e.type === "string" && e.data && typeof e.data.object === "object" ? e : null;
  } catch {
    return null;
  }
}
