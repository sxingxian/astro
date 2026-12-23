/**
 * The app, locally, for development and the browser tests: the Worker (pages, API) on :8792, stand-ins for Neon's
 * HTTPS and WebSocket endpoints that answer from the local test Postgres, a stand-in Stripe on :8798 and a stand-in AI
 * gateway on :8799 (POST /mode with pass, flag_once, flag_always or decline sets how its checkers answer).
 *
 *   DATABASE_URL_TEST=postgres://migrator:migrator@127.0.0.1:5432/astro_test pnpm --filter @astro/api stack
 *
 * Local only: the Worker honours the stand-ins only while APP_URL is a local address. Stop with Ctrl+C.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { neonFetchOverPostgres, neonWsOverPostgres } from "@astro/db/testing";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const webUrl = url.replace("migrator:migrator", "astro_web:astro_web");
const pg = new URL(url);
const API_PORT = 8792;
const NEON_PORT = 4445;
const STRIPE_PORT = 8798;
const AI_PORT = 8799;
// Test and live each sign with their own secret; the stand-in tells them apart by the key the app used.
const WEBHOOK_SECRET = { test: "whsec_local_stack_test_0123456789", live: "whsec_local_stack_live_0123456789" } as const;
type Mode = keyof typeof WEBHOOK_SECRET;
const modeOf = (auth: string | undefined): Mode => (auth?.includes("rk_live_") ? "live" : "test");
const APP_URL = `http://127.0.0.1:${API_PORT}`;
const api = fileURLToPath(new URL("..", import.meta.url));

// The local secrets kept in apps/api/.dev.vars (the sign-in cookie's signing secret, the Turnstile test key).
const devVars = Object.fromEntries(
  readFileSync(`${api}/.dev.vars`, "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])
);

const fake = neonFetchOverPostgres(webUrl);
const neon = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const out = await fake.fetch("http://local/sql", { method: "POST", body });
  res.writeHead(out.status, { "content-type": "application/json" });
  res.end(await out.text());
});
await new Promise<void>((r) => neon.listen(NEON_PORT, "127.0.0.1", () => r()));
const ws = await neonWsOverPostgres(pg.hostname, Number(pg.port || 5432));

// A stand-in Stripe. Checkout opens a page on this server: visiting it pays (a signed checkout.session.completed is
// posted to the app, then the browser goes to success_url); ?cancel=1 goes to cancel_url. A refund posts charge.refunded.
const enc = new TextEncoder();
async function signed(payload: string, mode: Mode) {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey("raw", enc.encode(WEBHOOK_SECRET[mode]), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = Buffer.from(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`))).toString("hex");
  return `t=${t},v1=${mac}`;
}
async function webhook(type: string, object: Record<string, unknown>, mode: Mode) {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, livemode: mode === "live", data: { object } });
  await fetch(`${APP_URL}/api/stripe/webhook`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": await signed(payload, mode) }, body: payload });
}
const PRICE_AMOUNT: Record<string, number> = {};
const sessions = new Map<string, Record<string, unknown>>();
/** Held card payments (capture_method manual), as Stripe keeps them: held until charged or let go. */
const intents = new Map<string, { id: string; status: string; amount: number; currency: string }>();
const stripeFake = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const form = new URLSearchParams(body);
  const path = new URL(req.url ?? "/", "http://local").pathname;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (req.method === "POST" && path === "/v1/checkout/sessions") {
    const id = `cs_test_${crypto.randomUUID().replace(/-/g, "")}`;
    const price = form.get("line_items[0][price]") ?? "";
    // Prices seeded for the tests are named price_<currency>_<spread>; the app checks the amount it charged.
    const [, currency = "usd"] = price.split("_");
    const s = { mode: modeOf(req.headers.authorization), id, object: "checkout.session", url: `http://127.0.0.1:${STRIPE_PORT}/pay/${id}`, status: "open", payment_status: "unpaid", currency, amount_total: PRICE_AMOUNT[price] ?? null, client_reference_id: form.get("client_reference_id"), metadata: Object.fromEntries([...form].filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v])), success_url: form.get("success_url"), cancel_url: form.get("cancel_url"), price, hold: form.get("payment_intent_data[capture_method]") === "manual" };
    sessions.set(id, s);
    return send(200, s);
  }
  if (req.method === "POST" && path === "/v1/test/amounts") {
    Object.assign(PRICE_AMOUNT, JSON.parse(body) as Record<string, number>);
    return send(200, { ok: true });
  }
  const pay = path.match(/^\/pay\/(cs_test_\w+)$/);
  if (req.method === "GET" && pay) {
    const s = sessions.get(pay[1]!);
    if (!s) return send(404, { error: "no such session" });
    if (new URL(req.url ?? "/", "http://local").searchParams.get("cancel") === "1") {
      res.writeHead(302, { location: String(s.cancel_url) });
      return res.end();
    }
    // A held card leaves the checkout "unpaid" (held, not charged), as Stripe does.
    const pi = `pi_${String(s.id).slice(8)}`;
    if (s.hold) intents.set(pi, { id: pi, status: "requires_capture", amount: Number(s.amount_total), currency: String(s.currency) });
    Object.assign(s, { status: "complete", payment_status: s.hold ? "unpaid" : "paid", payment_intent: pi });
    await webhook("checkout.session.completed", s, s.mode as Mode);
    res.writeHead(302, { location: String(s.success_url) });
    return res.end();
  }
  const one = path.match(/^\/v1\/checkout\/sessions\/(cs_test_\w+)(\/expire)?$/);
  if (one) {
    const s = sessions.get(one[1]!);
    if (!s) return send(404, { error: { type: "invalid_request_error" } });
    if (one[2]) Object.assign(s, { status: "expired" });
    return send(200, s);
  }
  const intent = path.match(/^\/v1\/payment_intents\/(pi_\w+)(\/capture|\/cancel)?$/);
  if (intent) {
    const p = intents.get(intent[1]!);
    if (!p) return send(404, { error: { type: "invalid_request_error", code: "resource_missing" } });
    if (intent[2] && p.status !== "requires_capture") return send(400, { error: { type: "invalid_request_error", code: "payment_intent_unexpected_state" } });
    if (intent[2] === "/capture") p.status = "succeeded";
    if (intent[2] === "/cancel") p.status = "canceled";
    return send(200, p);
  }
  if (req.method === "POST" && path === "/v1/refunds") {
    const pi = form.get("payment_intent");
    const mode = modeOf(req.headers.authorization);
    const id = `re_${crypto.randomUUID().replace(/-/g, "")}`;
    send(200, { id, status: "succeeded" });
    setTimeout(() => void webhook("charge.refunded", { id: `ch_${id}`, payment_intent: pi, refunds: { data: [{ id }] } }, mode), 50);
    return;
  }
  send(404, { error: { type: "invalid_request_error", message: `${req.method} ${path} isn't faked` } });
});
await new Promise<void>((r) => stripeFake.listen(STRIPE_PORT, "127.0.0.1", () => r()));

// A stand-in AI gateway: writers get a draft (or a decline); checkers pass or flag as the mode says.
let mode: "pass" | "flag_once" | "flag_always" | "decline" = "pass";
let flagged = 0;
const aiFake = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const path = new URL(req.url ?? "/", "http://local").pathname;
  if (req.method === "POST" && path === "/mode") {
    mode = (JSON.parse(body) as { mode: typeof mode }).mode;
    flagged = 0;
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ mode }));
  }
  const checker = body.includes('\\"pass\\": true|false');
  let text: string;
  if (checker) {
    const fail = mode === "flag_always" || (mode === "flag_once" && flagged++ === 0);
    text = JSON.stringify(fail ? { pass: false, issues: ["It promises an outcome."] } : { pass: true, issues: [] });
  } else if (mode === "decline") {
    text = JSON.stringify({ declined: "unsafe_question" });
  } else {
    const paragraphs = ["Your path asks for patience.", "Your challenge is to let go of the old plan.", "Your guide is the friend who listens."];
    text = JSON.stringify({ paragraphs, closing: "What would you do if you trusted yourself a little more?" });
  }
  const reply = path.startsWith("/gateway/anthropic") ? { content: [{ type: "text", text }] } : path.startsWith("/gateway/google-ai-studio") ? { candidates: [{ content: { parts: [{ text }] } }] } : { choices: [{ message: { content: text } }] };
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify(reply));
});
await new Promise<void>((r) => aiFake.listen(AI_PORT, "127.0.0.1", () => r()));

const children: ChildProcess[] = [];
function run(cwd: string, args: string[]) {
  // Same process group as this script: Ctrl+C or the test runner stopping the group stops wrangler and workerd too.
  // --local: no remote bindings (Workers AI), so no Cloudflare sign-in is needed.
  const child = spawn("pnpm", ["exec", "wrangler", "dev", "--local", ...args], { cwd, stdio: "inherit", env: process.env });
  children.push(child);
}

const vars: Record<string, string> = {
  APP_URL,
  DATABASE_URL: webUrl,
  BETTER_AUTH_SECRET: devVars.BETTER_AUTH_SECRET!,
  PASS_SECRET: "local-stack-pass-secret-0123456789abcdef",
  NEON_FETCH_ENDPOINT: `http://127.0.0.1:${NEON_PORT}/sql`,
  NEON_WS_PROXY: ws.address,
  MAIL_DRIVER: "outbox",
  TURNSTILE_MODE: "off",
  HIBP_CHECK: "off",
  PUBLIC_TURNSTILE_SITE_KEY: devVars.PUBLIC_TURNSTILE_SITE_KEY ?? "1x00000000000000000000AA",
  ADMIN_URL: devVars.ADMIN_URL ?? "http://127.0.0.1:8791/admin",
  MAINTENANCE_CACHE_SECONDS: "1",
  STRIPE_TEST_SECRET_KEY: "rk_test_local",
  STRIPE_TEST_WEBHOOK_SECRET: WEBHOOK_SECRET.test,
  STRIPE_LIVE_SECRET_KEY: "rk_live_local",
  STRIPE_LIVE_WEBHOOK_SECRET: WEBHOOK_SECRET.live,
  STRIPE_API_URL: `http://127.0.0.1:${STRIPE_PORT}`,
  AI_KEY_ENCRYPTION_KEY: "0".repeat(64),
  AI_GATEWAY_URL: `http://127.0.0.1:${AI_PORT}/gateway`,
  // Zi Wei (development value; the tab still stays hidden until ziwei_enabled is on).
  ZIWEI_DATA_KEY: "5".repeat(64),
  // Numbers (development values; the tab still stays hidden until numbers_enabled is on).
  NUMBERS_DATA_KEY: "4".repeat(64),
  NUMBERS_SEED_KEY: "local-stack-numbers-seed-0123456789abcdef"
};
run(api, ["--port", String(API_PORT), "--inspector-port", "9236", ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${v}`])]);

// Stop the Workers and exit at once; the stand-ins' open sockets close with the process.
const stop = () => {
  for (const c of children) c.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
