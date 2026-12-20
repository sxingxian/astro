/**
 * CPU budget check for the data Worker (free-plan design). Runs the Worker in the same runtime as Cloudflare
 * (wrangler dev), answers its database queries from the local test Postgres through a stand-in for Neon's HTTPS
 * endpoint, signs a test person in, and profiles each request over the DevTools protocol.
 *
 *   tsx scripts/cpu-budget.ts [--budget 25] [--entry test/fixtures/spin-worker.ts] [/api/me /api/today …]
 *
 * With no paths it checks every screen's read, the writes, the draw start (WebSocket driver) and sign-in (bcrypt in
 * Postgres). Given paths, it checks just those GETs.
 *
 * Exits 1 if any call doesn't answer as expected (status, and for member reads the pass state: `x-astro-pass`
 * `refresh` without a pass, `hit` with one), or if the median CPU of the warm calls is over the budget (ms) for the
 * usual request (with a pass) or over twice the budget for a request that checks Neon (no pass, sign-in, draw start).
 * p90 and max are printed too, as is each read's first (cache-cold) call. A median or first call over 8 ms prints
 * WARN without failing: worth a look before it meets the live 10 ms.
 *
 * Limits: the profiler adds overhead and samples every 0.1 ms (a gap longer than 2 ms between samples is time spent waiting and counts as one sample), and the local machine isn't Cloudflare's. It does
 * count time in the runtime's native Web Crypto (`test/cpu-budget.cpu.test.ts` proves both kinds). So this is a
 * regression guard; the gate is Cloudflare's own CPU numbers (Observability). Local readings vary by 2–3× from run
 * to run (shared machine, profiler), so the default budget (25 ms) is set to catch a Next.js-sized regression
 * (30–100 ms per request) without failing on noise.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { neonFetchOverPostgres, neonWsOverPostgres } from "@astro/db/testing";
import postgres from "postgres";
import WebSocket from "ws";

const args = process.argv.slice(2);
const opt = (name: string, fallback?: string) => {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const budget = Number(opt("--budget", "25"));
const entry = opt("--entry");
const runs = Number(opt("--runs", "13"));
// --only <text>: run just the cases whose label contains it; --top: print where each call's CPU went.
const only = opt("--only");
const top = args.includes("--top") ? (args.splice(args.indexOf("--top"), 1), true) : false;
const paths = args;

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const webUrl = url.replace("migrator:migrator", "astro_web:astro_web");
const PORT = 8795;
const INSPECTOR = 9235;
const NEON_PORT = 4445;
const SAMPLE_MS = 0.1;
const GAP_MS = 2;
const WARN_MS = 8;
const AUTH_SECRET = "cpu-budget-auth-secret-0123456789abcdef";
const PASS_SECRET = "cpu-budget-pass-secret-0123456789abcdef";
const root = fileURLToPath(new URL("..", import.meta.url));

/** Neon's SQL-over-HTTP endpoint, answered from the local Postgres. */
function startNeon(): Promise<{ server: Server; end: () => Promise<void> }> {
  const fake = neonFetchOverPostgres(webUrl);
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const out = await fake.fetch("http://local/sql", { method: "POST", body });
    res.writeHead(out.status, { "content-type": "application/json" });
    res.end(await out.text());
  });
  return new Promise((resolve) => server.listen(NEON_PORT, "127.0.0.1", () => resolve({ server, end: fake.end })));
}

const PASSWORD = "cpu budget correct horse";

/** A signed-in test person with a password; returns their sign-in cookie and email. */
/** A reading waiting for payment, and Stripe's signed "checkout completed" event for it. */
async function paidWebhook(email: string): Promise<Call> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  const session = `cs_cpu_${randomUUID()}`;
  const [r] = await sql<{ id: string }[]>`insert into paid_reading (user_id, spread, question, currency, amount_minor, stripe_session_id, time_zone, local_day)
    select id, 'three', 'What should I focus on?', 'sgd', 700, ${session}, 'Asia/Singapore', current_date from "user" where email = ${email} returning id`;
  await sql.end();
  const raw = JSON.stringify({ id: `evt_${randomUUID()}`, type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", amount_total: 700, currency: "sgd", payment_intent: "pi_cpu", metadata: { reading_id: r!.id } } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", "whsec_cpu_0123456789").update(`${t}.${raw}`).digest("hex");
  return { method: "POST", path: "/api/stripe/webhook", raw, headers: { "stripe-signature": `t=${t},v1=${sig}` } };
}

/** A ready AI reading of the person's (Plan 5 Part 3: its page offers "Challenge this reading"). */
async function readyAiReading(email: string): Promise<string> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  const [r] = await sql<{ id: string }[]>`insert into paid_reading (user_id, spread, question, currency, amount_minor, status, time_zone, local_day, draft)
    select id, 'one', 'What should I focus on?', 'sgd', 400, 'ready', 'Asia/Singapore', current_date, ${sql.json({ paragraphs: ["The Star says hope."], closing: "What will you grow?" })} from "user" where email = ${email} returning id`;
  await sql.end();
  return r!.id;
}

/** Three reviews of a reader, from three delivered readings (Plan 5 Part 3). */
async function reviewsOf(readerEmail: string, by: string): Promise<string> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  const id = (await sql<{ id: string }[]>`select id from "user" where email = ${readerEmail}`)[0]!.id;
  await sql`insert into reader_profile (user_id, display_name, approved_at) values (${id}, 'Cpu', now()) on conflict (user_id) do update set approved_at = now()`;
  for (const stars of [5, 4, 4]) {
    const [r] = await sql<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, reader_id, reply, delivered_at)
      select u.id, 'reader', 'one', 'q', 'sgd', 2000, 'ready', 'UTC', current_date, ${id}, ${sql.json({ paragraphs: ["x"], closing: "y" })}, now() from "user" u where u.email = ${by} returning id`;
    await sql`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment) select ${r!.id}, ${id}, u.id, ${stars}, 'Kind and clear.' from "user" u where u.email = ${by}`;
  }
  await sql.end();
  return id;
}

/** Turns a boolean site setting on or off. */
async function setSetting(key: string, on: boolean): Promise<void> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  await sql`insert into app_setting (key, value) values (${key}, ${String(on)}::text::jsonb) on conflict (key) do update set value = excluded.value`;
  await sql.end();
}

/** Three AI services from three companies with role slots, prices, and AI readings on sale. */
async function seedPaid(): Promise<void> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  await sql`delete from ai_role_slot`;
  await sql`delete from ai_service`;
  const ids: string[] = [];
  for (const [i, p] of (["anthropic", "openai", "gemini"] as const).entries()) {
    const [row] = await sql<{ id: string }[]>`insert into ai_service (provider, name, company, model, enabled, last_test_ok) values (${p}, ${p}, ${p}, 'm', true, true) returning id`;
    ids.push(row!.id);
    void i;
  }
  for (const [r, role] of (["writer", "checker_1", "checker_2"] as const).entries())
    for (let pos = 0; pos < 3; pos++) await sql`insert into ai_role_slot (role, position, service_id) values (${role}, ${pos}, ${ids[(r + pos) % 3]!})`;
  await sql`insert into price (product, spread, currency, amount_minor, stripe_price_id) values ('ai_reading', 'one', 'sgd', 400, 'price_1'), ('ai_reading', 'three', 'sgd', 700, 'price_3') on conflict do nothing`;
  await sql`insert into app_setting (key, value) values ('ai_reading_on_sale', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
  await sql.end();
}

async function testPerson({ reader = false, locale = "en", birthday = null as string | null, deck = "astro" } = {}): Promise<{ cookie: string; email: string }> {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  const uid = randomUUID();
  const email = `cpu-${uid}@example.com`;
  const token = randomUUID().replace(/-/g, "");
  const prehash = createHash("sha256").update(PASSWORD).digest("base64");
  await sql`insert into "user" (id, email, name, email_verified, time_zone, locale, birthday, deck) values (${uid}, ${email}, '', true, 'Asia/Singapore', ${locale}, ${birthday}, ${deck})`;
  await sql`insert into account (id, account_id, provider_id, user_id, password) values (${randomUUID()}, ${uid}, 'credential', ${uid}, 'bcrypt-sha256$' || crypt(${prehash}, gen_salt('bf', 12)))`;
  await sql`insert into session (id, token, user_id, expires_at, surface) values (${randomUUID()}, ${token}, ${uid}, ${new Date(Date.now() + 3_600_000)}, 'app')`;
  if (reader) {
    await sql`insert into reader_role (user_id, granted_by) values (${uid}, ${uid})`;
    await sql`insert into guideline_acceptance (user_id, version) select ${uid}, coalesce(max(id), 0) from text_version where kind = 'guidelines'`;
    // An approved profile, so the desk builds its request lists too.
    await sql`insert into reader_profile (user_id, display_name, approved_at, taking_requests) values (${uid}, 'CPU Reader', now(), true)`;
  }
  await sql.end();
  return { cookie: `astro.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", AUTH_SECRET).update(token).digest("base64")}`)}`, email };
}

function startWorker(wsProxy: string): ChildProcess {
  const vars = {
    DATABASE_URL: webUrl,
    BETTER_AUTH_SECRET: AUTH_SECRET,
    PASS_SECRET,
    APP_URL: `http://127.0.0.1:${PORT}`,
    NEON_FETCH_ENDPOINT: `http://127.0.0.1:${NEON_PORT}/sql`,
    NEON_WS_PROXY: wsProxy,
    MAIL_DRIVER: "outbox",
    TURNSTILE_MODE: "off",
    HIBP_CHECK: "off",
    // Paid readings (plan 4 part 2a): test keys and local addresses only.
    STRIPE_SECRET_KEY: "rk_test_cpu",
    STRIPE_WEBHOOK_SECRET: "whsec_cpu_0123456789",
    STRIPE_API_URL: "http://127.0.0.1:8798",
    AI_KEY_ENCRYPTION_KEY: "0".repeat(64),
    ZIWEI_DATA_KEY: "1".repeat(64),
    NUMBERS_DATA_KEY: "2".repeat(64),
    NUMBERS_SEED_KEY: "cpu-budget-numbers-seed-0123456789abcdef",
    AI_GATEWAY_URL: "http://127.0.0.1:8799/gateway"
  };
  const cli = ["exec", "wrangler", "dev", "--local", ...(entry ? [entry] : []), "--port", String(PORT), "--host", `127.0.0.1:${PORT}`, "--inspector-port", String(INSPECTOR)];
  for (const [k, v] of Object.entries(vars)) cli.push("--var", `${k}:${v}`);
  // Its own process group, so stopping it also stops wrangler and workerd under pnpm.
  const child = spawn("pnpm", cli, { cwd: root, stdio: ["ignore", "pipe", "pipe"], detached: true });
  // The Worker's own errors (a failed startup warm-up, say) are shown; the rest of wrangler's output isn't.
  for (const out of [child.stdout, child.stderr]) out?.on("data", (d: Buffer) => d.toString().split("\n").filter((l) => /ERROR|astro-api:/.test(l)).forEach((l) => console.error(`worker: ${l.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "")}`)));
  return child;
}

async function waitFor(u: string, ms = 90_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(u)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timed out waiting for ${u}`);
}

async function inspector() {
  const list = (await (await fetch(`http://127.0.0.1:${INSPECTOR}/json`)).json()) as { webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(list[0]!.webSocketDebuggerUrl, { origin: "https://devtools.devprod.cloudflare.dev" });
  await new Promise((r) => ws.once("open", r));
  let id = 0;
  const pending = new Map<number, (v: unknown) => void>();
  ws.on("message", (m) => {
    const d = JSON.parse(m.toString()) as { id?: number; result?: unknown };
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)!(d.result);
      pending.delete(d.id);
    }
  });
  const send = <T>(method: string, params: object = {}) =>
    new Promise<T>((resolve, reject) => {
      const i = ++id;
      const timer = setTimeout(() => reject(new Error(`inspector: no answer to ${method}`)), 15_000);
      pending.set(i, (v) => {
        clearTimeout(timer);
        resolve(v as T);
      });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  await send("Profiler.enable");
  await send("Profiler.setSamplingInterval", { interval: SAMPLE_MS * 1000 });
  return { send, close: () => ws.close() };
}

interface Profile {
  nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number } }[];
  samples: number[];
  timeDeltas: number[];
}

/** CPU time (ms) the Worker spent on one request: sampled time outside idle. */
interface Call {
  method?: "GET" | "POST" | "PUT";
  path: string;
  cookie?: string;
  body?: () => object;
  /** A body sent exactly as given (a signed Stripe webhook), with its own headers. */
  raw?: string;
  headers?: Record<string, string>;
}

const ORIGIN = `http://127.0.0.1:${PORT}`;
let ip = 0;
function call({ method = "GET", path, cookie, body, raw, headers: extra }: Call) {
  const headers: Record<string, string> = cookie ? { cookie } : {};
  if (method !== "GET") Object.assign(headers, { origin: ORIGIN, "content-type": "application/json", "cf-connecting-ip": `198.51.100.${(ip++ % 250) + 1}` });
  Object.assign(headers, extra ?? {});
  return fetch(`${ORIGIN}${path}`, { method, headers, body: raw ?? (body ? JSON.stringify(body()) : undefined), signal: AbortSignal.timeout(15_000) });
}

async function measure(send: Awaited<ReturnType<typeof inspector>>["send"], c: Call): Promise<{ ms: number; status: number; pass: string | null }> {
  await send("Profiler.start");
  const res = await call(c);
  await res.text();
  const { profile } = await send<{ profile: Profile }>("Profiler.stop");
  if (process.env.CPU_PROFILE_OUT) (await import("node:fs")).appendFileSync(process.env.CPU_PROFILE_OUT, JSON.stringify(profile) + "\n");
  const name = new Map(profile.nodes.map((n) => [n.id, n.callFrame.functionName]));
  let busy = 0;
  const self = new Map<string, number>();
  profile.samples.forEach((s, i) => {
    const fn = name.get(s);
    // V8 takes no samples while the Worker waits outside JavaScript (a subrequest, a timer), so the sample after a
    // wait carries the whole gap. Running code is sampled every 0.1 ms; a longer gap was waiting, so count 0.1 ms.
    const ms = profile.timeDeltas[i]! / 1000;
    const spent = ms > GAP_MS ? SAMPLE_MS : ms;
    if (fn !== "(idle)" && fn !== "(program)") busy += spent;
    if (top) {
      const f = profile.nodes.find((n) => n.id === s)!.callFrame;
      const key = `${f.functionName || "(anonymous)"} ${f.url.split("/").slice(-2).join("/")}:${f.lineNumber}`;
      self.set(key, (self.get(key) ?? 0) + spent);
    }
  });
  if (top) console.log([...self].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `  ${v.toFixed(1).padStart(6)} ms  ${k}`).join("\n"));
  return { ms: busy, status: res.status, pass: res.headers.get("x-astro-pass") };
}

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))]!;

const neon = await startNeon();
const ws = await neonWsOverPostgres();
const worker = startWorker(ws.address);
let failed = false;
try {
  const person = await testPerson();
  const { cookie } = person;
  // Wait on the profiler, not the Worker, so the first request below is the first the isolate ever handles.
  await waitFor(`http://127.0.0.1:${INSPECTOR}/json`);
  const { send, close } = await inspector();
  // The first request after the isolate starts (Workers Free restarts isolates often): nothing cached yet.
  const cold = await measure(send, { path: "/api/session", cookie });
  if (cold.status !== 200) throw new Error(`the first request answered ${cold.status}`);
  console.log(`${cold.ms > WARN_MS ? "WARN " : "ok   "} /api/session (fresh isolate, first request): ${cold.ms.toFixed(1)} ms`);

  /** Runs one case `runs` times; the first call warms the isolate and isn't counted. */
  /** `c` may be a setup run (unmeasured) before each call, for requests that can't repeat (a fresh draw). */
  async function check(label: string, c: Call | (() => Promise<Call>), ok: (r: { status: number; pass: string | null }) => boolean, limit: number) {
    if (only && !label.includes(only)) return;
    const results = [];
    for (let k = 0; k < runs; k++) results.push(await measure(send, typeof c === "function" ? await c() : c));
    // A cheap error page must never pass for a fast route: every call has to be the real answer.
    const wrong = results.find((r) => !ok(r));
    const warm = results.slice(1).map((r) => r.ms);
    const m = pct(warm, 0.5);
    const over = m > limit;
    failed ||= over || Boolean(wrong);
    const first = results[0]!.ms; // this isolate's first call of the case (for sign-in: its first Better Auth request)
    const stats = `median ${m.toFixed(1)} ms, p90 ${pct(warm, 0.9).toFixed(1)}, max ${Math.max(...warm).toFixed(1)}, first ${first.toFixed(1)} [${warm.map((x) => x.toFixed(1)).join(", ")}] budget ${limit} ms`;
    // Locally over ~8 ms is worth a look before it meets the live 10 ms (the local run has profiler overhead).
    if (wrong) console.log(`WRONG ${label}: status ${wrong.status}, x-astro-pass ${wrong.pass ?? "none"}`);
    else console.log(`${over ? "OVER " : m > WARN_MS || first > WARN_MS ? "WARN " : "ok   "} ${label}: ${stats}`);
  }

  /** A new person each time, with a sign-in cookie (and pass) and, if asked, today's reading started. */
  async function freshPerson(spread?: "one" | "three", birthday: string | null = null, deck = "astro") {
    const p = await testPerson({ birthday, deck });
    const me = await call({ path: "/api/me", cookie: p.cookie });
    const cookie = `${p.cookie}; astro.pass=${/astro\.pass=([^;]*)/.exec(me.headers.get("set-cookie") ?? "")?.[1]}`;
    if (!spread) return { cookie, sessionId: "" };
    const res = await call({ method: "POST", path: "/api/draw/start", cookie, body: () => ({ spread }) });
    return { cookie, sessionId: ((await res.json()) as { sessionId: string }).sessionId };
  }

  // A finished reading to read and write notes on (the draw start and pick, through the Worker).
  const start = await call({ method: "POST", path: "/api/draw/start", cookie, body: () => ({ spread: "one" }) });
  const { sessionId } = (await start.json()) as { sessionId: string };
  const picked = await call({ method: "POST", path: "/api/draw/pick", cookie, body: () => ({ sessionId, stage: "single", positions: [7] }) });
  if (!start.ok || !picked.ok) throw new Error(`could not draw a reading: ${start.status}, ${picked.status}`);

  const reads = paths.length ? paths : ["/api/me", "/api/session", "/api/today", "/api/journal", "/api/patterns", "/api/account", `/api/reading/${sessionId}`];
  for (const path of reads) {
    // Each read twice: without a pass (checks Neon, issues one) and with it (the usual case).
    // The first call: the isolate's wording and maintenance caches may still be empty (more database requests).
    const cold = await measure(send, { path, cookie });
    if (!only || path.includes(only)) console.log(`${cold.ms > WARN_MS ? "WARN " : "ok   "} ${path} (first call): ${cold.ms.toFixed(1)} ms`);
    const first = await call({ path, cookie });
    const pass = /astro\.pass=([^;]*)/.exec(first.headers.get("set-cookie") ?? "")?.[1];
    await check(`${path} (no pass)`, { path, cookie }, (r) => r.status === 200 && r.pass === "refresh", budget * 2);
    await check(`${path} (with pass)`, { path, cookie: pass ? `${cookie}; astro.pass=${pass}` : cookie }, (r) => r.status === 200 && r.pass === "hit", budget);
  }
  if (!paths.length) {
    const first = await call({ path: "/api/me", cookie });
    const withPass = `${cookie}; astro.pass=${/astro\.pass=([^;]*)/.exec(first.headers.get("set-cookie") ?? "")?.[1]}`;
    await check("/api/legal/terms (public)", { path: "/api/legal/terms" }, (r) => r.status === 200, budget);
    // Chinese (Plan 5 Part 4a): the session with Chinese wording and Chinese defaults filled in, for an account and a
    // guest, and changing the language (a database write and a fresh pass).
    const zh = await testPerson({ locale: "zh" });
    const zhFirst = await call({ path: "/api/me", cookie: zh.cookie });
    const zhPass = `${zh.cookie}; astro.pass=${/astro\.pass=([^;]*)/.exec(zhFirst.headers.get("set-cookie") ?? "")?.[1]}`;
    await check("/api/session (Chinese, with pass)", { path: "/api/session", cookie: zhPass }, (r) => r.status === 200 && r.pass === "hit", budget);
    await check("/api/session (Chinese guest)", { path: "/api/session", cookie: "astro-locale=zh" }, (r) => r.status === 200, budget);
    await check("PUT /api/locale (with pass)", { method: "PUT", path: "/api/locale", cookie: zhPass, body: () => ({ locale: "zh" }) }, (r) => r.status === 200, budget);
    await check("/api/promise (Chinese)", { path: "/api/promise?locale=zh" }, (r) => r.status === 200, budget);
    // Ask options read prices and check the AI setup (three services from three companies) each time.
    await seedPaid();
    await check("/api/ask/options (with pass)", { path: "/api/ask/options", cookie: withPass }, (r) => r.status === 200, budget);
    // Stripe's webhook for a paid Three pairs reading: checks the signature, shuffles and seals two decks, saves them.
    await check("POST /api/stripe/webhook (paid, Three pairs)", () => paidWebhook(person.email), (r) => r.status === 200, budget);
    // Reader pages (Stage 2): each checks the role in Neon itself, so these read the database every time.
    const reader = await testPerson({ reader: true });
    const entry = { readOn: "2026-11-20", place: "online", name: "Hannah", question: "", notes: "", consent: true, spread: "one", cards: { positions: [{ label: "Card", card: { id: "the-star", reversed: false } }], extras: [] } };
    await check("/api/desk (reader)", { path: "/api/desk", cookie: reader.cookie }, (r) => r.status === 200, budget);
    await check("POST /api/reader/log (reader)", { method: "POST", path: "/api/reader/log", cookie: reader.cookie, body: () => entry }, (r) => r.status === 200, budget);
    await check("/api/reader/log (reader)", { path: "/api/reader/log", cookie: reader.cookie }, (r) => r.status === 200, budget);
    await check("/api/offer (no offer)", { path: "/api/offer", cookie }, (r) => r.status === 200, budget);
    // Plan 5 Part 3: a ready AI reading's page (with the challenge box), asking for a free challenge, and reviews.
    const ready = await readyAiReading(person.email);
    await check("/api/ask/:id (ready AI reading, with pass)", { path: `/api/ask/${ready}`, cookie: withPass }, (r) => r.status === 200, budget);
    await check("POST /api/ask/:id/challenge (free)", async () => ({ method: "POST", path: `/api/ask/${await readyAiReading(person.email)}/challenge`, cookie: withPass, body: () => ({}) }), (r) => r.status === 200, budget);
    const reviewed = await reviewsOf(reader.email, person.email);
    await check("/api/readers/:id/reviews (with pass)", { path: `/api/readers/${reviewed}/reviews`, cookie: withPass }, (r) => r.status === 200, budget);
    await check("/api/desk/reviews (reader)", { path: "/api/desk/reviews", cookie: reader.cookie }, (r) => r.status === 200, budget);
    // Own-deck draws (Plan 5 Part 1): logging seals two decks' fingerprints; reading batches four queries.
    const pairs = ["the-chariot", "eight-of-wands", "the-hermit", "four-of-swords", "strength", "queen-of-cups"].map((card, i) => ({ card, reversed: i === 4 }));
    const own = { spread: "three", positions: pairs, question: "What should I focus on?" };
    await check("POST /api/own (log a draw)", async () => ({ method: "POST", path: "/api/own", cookie: (await freshPerson()).cookie, body: () => own }), (r) => r.status === 200, budget);
    const logged = await call({ method: "POST", path: "/api/own", cookie: withPass, body: () => own });
    const ownId = ((await logged.json()) as { id: string }).id;
    await check("/api/own/:id (with pass)", { path: `/api/own/${ownId}`, cookie: withPass }, (r) => r.status === 200, budget);
    await check("/api/export readings (with pass)", { path: "/api/export?part=readings&private=1", cookie: withPass }, (r) => r.status === 200, budget);
    await check("/api/export paid (with pass)", { path: "/api/export?part=paid", cookie: withPass }, (r) => r.status === 200, budget);
    await check("POST /api/reading/:id/note (with pass)", { method: "POST", path: `/api/reading/${sessionId}/note`, cookie: withPass, body: () => ({ body: `Note ${Math.random()}` }) }, (r) => r.status === 200, budget);
    // Returns today's three-card reading in progress after the first call (start_draw takes the lock each time).
    await check("POST /api/draw/start (today's reading again)", { method: "POST", path: "/api/draw/start", cookie: withPass, body: () => ({ spread: "three" }) }, (r) => r.status === 200, budget * 2);
    await check("POST /api/draw/start fresh (shuffle and save)", async () => ({ method: "POST", path: "/api/draw/start", cookie: (await freshPerson()).cookie, body: () => ({ spread: "three" }) }), (r) => r.status === 200, budget * 2);
    // Astro Marseille offered and chosen: 24 trumps and 56 Minors shuffled, same budget.
    await setSetting("astro_marseille", true);
    await check("POST /api/draw/start fresh (Astro Marseille)", async () => ({ method: "POST", path: "/api/draw/start", cookie: (await freshPerson(undefined, null, "astro_marseille")).cookie, body: () => ({ spread: "three" }) }), (r) => r.status === 200, budget * 2);
    // Guidance card (9 Dec): a 52-card Astro Oracle shuffle sealed beside the tarot (Tarot + Oracle, the role Advice).
    await setSetting("guidance_cards", true);
    const withGuidance = async () => {
      const p = await freshPerson();
      await call({ method: "PUT", path: "/api/account/read-mode", cookie: p.cookie, body: () => ({ mode: "both" }) });
      return p.cookie;
    };
    await check("POST /api/draw/start fresh (with a guidance card)", async () => ({ method: "POST", path: "/api/draw/start", cookie: await withGuidance(), body: () => ({ spread: "three" }) }), (r) => r.status === 200, budget * 2);
    // Both (Part B, 20 Dec): the same one shuffle, with a Theme and an Advice pick from it.
    const withBoth = async () => {
      const cookie = await withGuidance();
      await call({ method: "PUT", path: "/api/account/guidance", cookie, body: () => ({ choice: "both" }) });
      return cookie;
    };
    await check("POST /api/draw/start fresh (Both guidance cards)", async () => ({ method: "POST", path: "/api/draw/start", cookie: await withBoth(), body: () => ({ spread: "three" }) }), (r) => r.status === 200, budget * 2);
    await setSetting("guidance_cards", false);
    // Oracle readings (three ways, 20 Dec): one 52-card Astro Oracle shuffle, then three cards picked; Today reads four draws.
    await setSetting("oracle_readings", true);
    await check("POST /api/draw/start fresh (Oracle three)", async () => ({ method: "POST", path: "/api/draw/start", cookie: (await freshPerson()).cookie, body: () => ({ spread: "oracle_three" }) }), (r) => r.status === 200, budget * 2);
    await check("PUT /api/account/read-mode", async () => ({ method: "PUT", path: "/api/account/read-mode", cookie: (await freshPerson()).cookie, body: () => ({ mode: "oracle" }) }), (r) => r.status === 200, budget);
    await check("/api/today (with oracle readings, with pass)", { path: "/api/today", cookie: withPass }, (r) => r.status === 200, budget);
    await setSetting("oracle_readings", false);
    // Zi Wei Dou Shu (Part B): saving checks the chart's shape and seals it; reading opens it. Never calculates one.
    await setSetting("ziwei_enabled", true);
    const zwChart = (JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: unknown }[])[0]!.chart;
    const zwBody = { birth: { date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 870 }, city: 1880252, calcAs: "female" }, chart: zwChart };
    await check("PUT /api/ziwei/me (check and seal a chart)", async () => ({ method: "PUT", path: "/api/ziwei/me", cookie: (await freshPerson()).cookie, body: () => zwBody }), (r) => r.status === 200, budget);
    const zw = await freshPerson();
    await call({ method: "PUT", path: "/api/ziwei/me", cookie: zw.cookie, body: () => zwBody });
    await check("/api/ziwei/me (open a chart)", { path: "/api/ziwei/me", cookie: zw.cookie }, (r) => r.status === 200, budget);
    // The daily insight (Part C1): the pass from the Chart tab, and the day's lines refused without one.
    await check("/api/ziwei/pass (no pass)", { path: "/api/ziwei/pass", cookie: zw.cookie }, (r) => r.status === 200, budget);
    await check("/api/ziwei/day (no pass)", { path: "/api/ziwei/day", cookie: zw.cookie }, (r) => r.status === 402, budget);
    // Zi Wei AI readings (Part C2): prices, limits and AI readiness for the Zi Wei Ask screen.
    await setSetting("ziwei_ai_on_sale", true);
    await check("/api/ziwei/ask (on sale)", { path: "/api/ziwei/ask", cookie: zw.cookie }, (r) => r.status === 200, budget);
    await check("/api/ziwei/readings", { path: "/api/ziwei/readings", cookie: zw.cookie }, (r) => r.status === 200, budget);
    await setSetting("ziwei_ai_on_sale", false);
    await setSetting("ziwei_enabled", false);
    // Numbers (Part A): saving seals the details; the free view opens them and works out the person's whole day.
    await setSetting("numbers_enabled", true);
    const nbBody = { birth: "1990-05-14", calculateAs: "male", expression: 7, sounds: true, understood: true };
    await check("PUT /api/numbers/me (seal details)", async () => ({ method: "PUT", path: "/api/numbers/me", cookie: (await freshPerson()).cookie, body: () => nbBody }), (r) => r.status === 200, budget);
    const nb = await freshPerson();
    await call({ method: "PUT", path: "/api/numbers/me", cookie: nb.cookie, body: () => nbBody });
    await check("/api/numbers/today (open details, work out the day)", { path: "/api/numbers/today", cookie: nb.cookie }, (r) => r.status === 200, budget);
    await setSetting("numbers_enabled", false);
    // Seasonal spreads (Plan 5 Part 4b): a birthday today opens the Birthday spread (one deck of 78, three picks).
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
    const seasonKey = `birthday-${today.slice(0, 4)}`;
    const bday = await freshPerson(undefined, today.slice(5));
    await check("/api/today (a season open)", { path: "/api/today", cookie: bday.cookie }, (r) => r.status === 200, budget);
    await check("/api/today (guest, with time zone)", { path: "/api/today?tz=Asia/Singapore" }, (r) => r.status === 200, budget);
    await check("POST /api/season/start fresh (shuffle and save)", async () => ({ method: "POST", path: "/api/season/start", cookie: (await freshPerson(undefined, today.slice(5))).cookie, body: () => ({ key: seasonKey }) }), (r) => r.status === 200, budget * 2);
    const season = (await (await call({ method: "POST", path: "/api/season/start", cookie: bday.cookie, body: () => ({ key: seasonKey }) })).json()) as { sessionId: string };
    await call({ method: "POST", path: "/api/draw/pick", cookie: bday.cookie, body: () => ({ sessionId: season.sessionId, stage: "single", positions: [3, 30, 60] }) });
    await check("/api/season/:id (with pass)", { path: `/api/season/${season.sessionId}`, cookie: bday.cookie }, (r) => r.status === 200, budget);
    await check("POST /api/draw/pick", async () => {
      const p = await freshPerson("one");
      return { method: "POST", path: "/api/draw/pick", cookie: p.cookie, body: () => ({ sessionId: p.sessionId, stage: "single", positions: [7] }) };
    }, (r) => r.status === 200, budget);
    await check("POST /api/auth/sign-out", async () => ({ method: "POST", path: "/api/auth/sign-out", cookie: (await testPerson()).cookie }), (r) => r.status === 200, budget);
    await check("POST /api/auth/sign-in/email (bcrypt in Postgres)", { method: "POST", path: "/api/auth/sign-in/email", body: () => ({ email: person.email, password: PASSWORD }) }, (r) => r.status === 200, budget * 2);
  }
  close();
} finally {
  try {
    process.kill(-worker.pid!, "SIGTERM");
  } catch {
    /* already gone */
  }
  neon.server.close();
}
process.exit(failed ? 1 : 0);
