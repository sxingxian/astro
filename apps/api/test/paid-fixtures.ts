import { encryptKey } from "@astro/server";
import { admin, env } from "./helpers";

/** The paid-reading settings a test Worker gets (local Stripe address, test keys). */
export const MASTER = "0".repeat(64);
/** Live mode's webhook secret: most tests sell in live mode (open to everyone), so their events are signed with it. */
export const WEBHOOK_SECRET = "whsec_test_local_0123456789";
export const TEST_WEBHOOK_SECRET = "whsec_test_mode_local_0123456789";
export const STRIPE_URL = "http://127.0.0.1:8798";

export interface Sent {
  readingId: string;
  step: string;
  tries: number;
}

/** A queue that records what was sent. */
/** The reading-step messages only (sweep nudges left out). */
export const steps = (sent: unknown[]) => sent.filter((m) => !(typeof m === "object" && m !== null && "kind" in m));

export function fakeQueue() {
  const sent: Sent[] = [];
  return { sent, binding: { send: async (m: Sent) => void sent.push(m), sendBatch: async () => undefined } };
}

/** A Stripe stand-in: records each call and answers from `answers` by method + path (first match by prefix). */
export function fakeStripe(answers: Record<string, (body: URLSearchParams, url: string) => { status?: number; json: unknown }> = {}) {
  const calls: { method: string; path: string; body: URLSearchParams; headers: Headers }[] = [];
  let n = 0;
  const tag = Math.random().toString(36).slice(2, 8);
  const sessionId = (i: number) => `cs_test_${tag}_${i}`;
  const fetch: typeof globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
    calls.push({ method, path: url.pathname, body, headers: new Headers(init?.headers) });
    const key = Object.keys(answers).find((k) => `${method} ${url.pathname}`.startsWith(k));
    if (key) {
      const a = answers[key]!(body, url.pathname);
      return new Response(JSON.stringify(a.json), { status: a.status ?? 200 });
    }
    if (method === "POST" && url.pathname === "/v1/checkout/sessions") {
      n += 1;
      return new Response(JSON.stringify({ id: sessionId(n), url: `${STRIPE_URL}/pay/${sessionId(n)}` }), { status: 200 });
    }
    if (method === "GET" && /^\/v1\/checkout\/sessions\/[^/]+$/.test(url.pathname)) {
      const id = url.pathname.split("/")[4];
      return new Response(JSON.stringify({ id, url: `${STRIPE_URL}/pay/${id}`, payment_status: "unpaid" }), { status: 200 });
    }
    if (method === "POST" && /\/v1\/checkout\/sessions\/[^/]+\/expire$/.test(url.pathname)) return new Response(JSON.stringify({ id: url.pathname.split("/")[4], status: "expired" }), { status: 200 });
    if (method === "POST" && url.pathname === "/v1/refunds") return new Response(JSON.stringify({ id: `re_${calls.length}`, status: "pending" }), { status: 200 });
    return new Response(JSON.stringify({ error: { type: "invalid_request_error", code: "unexpected_call" } }), { status: 400 });
  }) as typeof globalThis.fetch;
  return { calls, fetch, sessionId };
}

/** Worker settings with paid readings turned on. */
export const paidEnv = (queue: ReturnType<typeof fakeQueue>, extra: Record<string, unknown> = {}) => ({
  ...env,
  STRIPE_LIVE_SECRET_KEY: "rk_live_local",
  STRIPE_LIVE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  STRIPE_TEST_SECRET_KEY: "rk_test_local",
  STRIPE_TEST_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
  STRIPE_API_URL: STRIPE_URL,
  AI_KEY_ENCRYPTION_KEY: MASTER,
  AI_GATEWAY_URL: "http://127.0.0.1:8799/gateway",
  READINGS: queue.binding,
  ...extra
});

export const COMPANIES = ["Anthropic", "OpenAI", "Google"] as const;

/**
 * Three AI services from three companies (each with 3 role slots, so every role has fallbacks), synced prices for
 * both spreads in both currencies, and AI readings on sale.
 */
export async function seedPaidSetup({ onSale = true, prices = true, mode = "live" as "test" | "live" } = {}) {
  await admin`delete from ai_role_slot`;
  await admin`delete from ai_service`;
  await admin`delete from price`;
  const providers = ["anthropic", "openai", "gemini"] as const;
  const ids: string[] = [];
  for (let i = 0; i < 3; i++) {
    const [row] = await admin<{ id: string }[]>`insert into ai_service (provider, name, company, model, enabled, last_test_ok, timeout_ms)
      values (${providers[i]!}, ${COMPANIES[i]!}, ${COMPANIES[i]!}, ${`model-${i}`}, true, true, 5000) returning id`;
    const box = await encryptKey(MASTER, `key-${i}-0123456789abcdef`, row!.id);
    await admin`update ai_service set key_ciphertext = ${Buffer.from(box.ciphertext)}, key_iv = ${Buffer.from(box.iv)}, key_last4 = 'cdef' where id = ${row!.id}`;
    ids.push(row!.id);
  }
  // writer: A, B, C; checker 1: B, C, A; checker 2: C, A, B
  const roles = ["writer", "checker_1", "checker_2"] as const;
  for (let r = 0; r < 3; r++) for (let pos = 0; pos < 3; pos++) await admin`insert into ai_role_slot (role, position, service_id) values (${roles[r]!}, ${pos}, ${ids[(r + pos) % 3]!})`;
  if (prices)
    for (const [spread, sgd, usd] of [["one", 400, 300], ["three", 700, 500]] as const) {
      for (const m of ["test", "live"] as const) {
        const tag = m === "test" ? "_test" : "";
        await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('ai_reading', ${spread}, 'sgd', ${m}, ${sgd}, ${`price_sgd_${spread}${tag}`}), ('ai_reading', ${spread}, 'usd', ${m}, ${usd}, ${`price_usd_${spread}${tag}`})`;
      }
    }
  await admin`insert into app_setting (key, value) values ('stripe_mode', ${JSON.stringify(mode)}::jsonb) on conflict (key) do update set value = excluded.value`;
  await admin`insert into app_setting (key, value) values ('ai_reading_on_sale', ${JSON.stringify(onSale)}::jsonb) on conflict (key) do update set value = excluded.value`;
  return ids;
}

const te = new TextEncoder();
/** A Stripe-Signature header for `payload`, signed now (or at `t`) with the test webhook secret. */
export async function stripeSignature(payload: string, t = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET) {
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(`${t}.${payload}`)));
  return `t=${t},v1=${[...mac].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** A paid reading row waiting for payment, as POST /api/ask leaves it. */
export async function awaitingReading(
  uid: string,
  { spread = "three", currency = "sgd", amount = 700, session = `cs_${Math.random().toString(36).slice(2)}`, status = "awaiting_payment", mode = "live", kind = "ai", pickedBy = "person", chosen = null as string | null, day = "2026-11-29" } = {}
) {
  const [row] = await admin<{ id: string }[]>`insert into paid_reading (user_id, spread, question, currency, amount_minor, status, stripe_session_id, stripe_mode, time_zone, local_day, kind, picked_by, chosen_reader_id)
    values (${uid}, ${spread}, 'What should I focus on?', ${currency}, ${amount}, ${status}, ${session}, ${mode}, 'Asia/Singapore', ${day}, ${kind}, ${pickedBy}, ${chosen}) returning id`;
  return { id: row!.id, session };
}

/** Reader readings on sale, with synced reader prices in both modes and currencies. */
export async function seedReaderSetup({ onSale = true } = {}) {
  await admin`delete from price where product = 'reader_reading'`;
  for (const [spread, sgd, usd] of [["one", 2000, 1500], ["three", 3500, 2500]] as const)
    for (const m of ["test", "live"] as const) {
      const tag = m === "test" ? "_test" : "";
      await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('reader_reading', ${spread}, 'sgd', ${m}, ${sgd}, ${`price_r_sgd_${spread}${tag}`}), ('reader_reading', ${spread}, 'usd', ${m}, ${usd}, ${`price_r_usd_${spread}${tag}`})`;
    }
  await admin`insert into app_setting (key, value) values ('reader_reading_on_sale', ${JSON.stringify(onSale)}::jsonb) on conflict (key) do update set value = excluded.value`;
  await admin`update reader_profile set taking_requests = false`;
}

/** A reader with a profile: approved and taking requests unless told otherwise. */
export async function readerWithProfile(person: (o: { reader: boolean }) => Promise<{ uid: string; cookie: string }>, { approved = true, taking = true, name = "Luna" } = {}) {
  const r = await person({ reader: true });
  await admin`insert into reader_profile (user_id, display_name, bio, focus, approved_at, taking_requests)
    values (${r.uid}, ${name}, 'Gentle, practical readings.', ${["love", "career"]}, ${approved ? new Date() : null}, ${taking})`;
  return r;
}

export type Reply = { status?: number; text?: string };
export type Script = { writer: Reply[]; checker_1: Reply[]; checker_2: Reply[]; fallback?: Reply[] };
export const DRAFT = JSON.stringify({ paragraphs: ["The Star behind you says hope.", "The Magician says you have the tools.", "The Chariot reversed says pace yourself."], closing: "What skill will you grow?" });
export const PASS = JSON.stringify({ pass: true, issues: [] });
export const FAIL = JSON.stringify({ pass: false, issues: ["Names the Tower, which wasn't drawn."] });

/** A stand-in AI gateway: each provider's path answers for one role, in order. Records every request body. */
export function fakeAi(script: Script) {
  const bodies: { path: string; body: string }[] = [];
  const next = (k: keyof Script) => script[k]?.shift() ?? { text: PASS };
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    bodies.push({ path: url.pathname, body: String(init?.body ?? "") });
    const p = url.pathname;
    const role: keyof Script = p.includes("/anthropic/") ? "writer" : p.includes("/openai/") ? "checker_1" : p.includes("google-ai-studio") ? "checker_2" : "fallback";
    const r = next(role);
    if (r.status && r.status !== 200) return new Response("busy", { status: r.status });
    const text = r.text ?? PASS;
    const json = role === "writer" ? { content: [{ type: "text", text }] } : role === "checker_2" ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] };
    return new Response(JSON.stringify(json), { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, bodies };
}

