import { securityHeaders } from "@astro/server/csp";
import { env as startupEnv } from "cloudflare:workers";
import { Hono } from "hono";
import { LinearRouter } from "hono/router/linear-router";
import { authFor, authRoutes } from "./auth";
import { httpDb, who, wsDb, type AppEnv, type Deps } from "./context";
import { checkEnv, stripeForEnv, type RawEnv } from "./env";
import { partnerTeller } from "./partner";
import { createMailer } from "@astro/app-core/mail";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { claimSweep, sweep, SWEEP_EVERY_S } from "@astro/app-core/paid/sweep";
import { alertCap, retestPaused } from "@astro/app-core/paid/services";
import { captureDue } from "@astro/app-core/paid/capture";
import type { QueueMessage } from "@astro/app-core/paid/types";
import { askRoutes } from "./routes/ask";
import { deskRoutes } from "./routes/desk";
import { drawRoutes } from "./routes/draw";
import { stripeRoutes } from "./routes/stripe";
import { readerRoutes } from "./routes/reader";
import { countRoutes } from "./routes/counts";
import { exportRoutes } from "./routes/export";
import { ownRoutes } from "./routes/own";
import { seasonRoutes } from "./routes/season";
import { maintenance, readRoutes } from "./routes/reads";
import { writeRoutes } from "./routes/writes";
import { ziweiRoutes } from "./routes/ziwei";
import { nikoRoutes } from "./routes/niko";
import { numbersRoutes } from "./routes/numbers";
import { tgRoutes } from "./routes/tg";

/** The data Worker: the app's API under /api (the pages themselves are static files). */
export function createApp({ db = httpDb, txDb = wsDb, now = Date.now, fetch: outFetch = (...a) => fetch(...a) }: Deps = {}) {
  // LinearRouter: no route table to compile on an isolate's first request (Workers Free restarts isolates often).
  const app = new Hono<AppEnv>({ router: new LinearRouter() }).basePath("/api");

  app.use("*", async (c, next) => {
    await next();
    for (const [k, v] of Object.entries(securityHeaders)) c.res.headers.set(k, v);
    c.res.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    c.res.headers.set("X-Robots-Tag", "noindex");
    // Nothing is cached unless a route says so (only the public landing wording does).
    if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store");
  });
  app.use("*", async (c, next) => {
    const env = checkEnv(c.env);
    if (!env) {
      console.error("astro-api: missing or invalid settings");
      return c.json({ error: "server_error" }, 500);
    }
    c.set("env", env);
    c.set("now", now);
    c.set("fetch", outFetch);
    let client: ReturnType<typeof db> | undefined;
    c.set("db", () => (client ??= db(env)));
    let tx: ReturnType<typeof txDb> | undefined;
    c.set("txDb", () => (tx ??= txDb(env)).db);
    try {
      await next();
    } finally {
      if (tx) {
        const end = tx.end().catch(() => {});
        try {
          c.executionCtx.waitUntil(end);
        } catch {
          await end; // tests call the app without an execution context
        }
      }
    }
  });

  // `keys`: whether astro-api accepted each feature's data key, so the portal can say why a tab stays hidden. Only
  // yes/no, never anything about the key itself.
  app.get("/health", (c) => {
    const env = c.get("env");
    return c.json({ ok: true, keys: { ziwei: Boolean(env.ziweiKey), numbers: Boolean(env.numbersKey && env.numbersSeed) } });
  });

  // While paused, everything but health, the landing build's wording, the session read and Stripe's webhook (payments
  // already taken must still be confirmed) answers 503.
  const ALWAYS_ON = new Set(["/api/health", "/api/copy/landing", "/api/promise", "/api/session", "/api/stripe/webhook"]);
  app.use("*", async (c, next) => {
    if (ALWAYS_ON.has(c.req.path)) return next();
    const state = await maintenance(c);
    if (!state.on) return next();
    c.header("retry-after", "300");
    return c.json({ error: "maintenance" }, 503);
  });
  authRoutes(app);
  drawRoutes(app);
  askRoutes(app);
  stripeRoutes(app);
  writeRoutes(app);
  readerRoutes(app);
  ownRoutes(app);
  seasonRoutes(app);
  ziweiRoutes(app);
  numbersRoutes(app);
  nikoRoutes(app);
  tgRoutes(app);
  exportRoutes(app);
  countRoutes(app);
  deskRoutes(app);
  readRoutes(app);

  app.get("/me", async (c) => {
    const w = await who(c);
    return w ? c.json({ user: { id: w.uid, reader: w.reader } }) : c.json({ user: null }, 401);
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((e, c) => {
    // The error's kind and code only (a database or Stripe code): Drizzle's messages carry the query's values (a session token).
    const code = (e as { cause?: { code?: unknown } }).cause?.code ?? (e as { code?: unknown }).code;
    console.error("astro-api:", e instanceof Error ? e.name : "error", typeof code === "string" ? code : "");
    return c.json({ error: "server_error" }, 500);
  });
  return app;
}

const app = createApp();

/**
 * Builds Better Auth while the isolate starts, before its first request: Workers counts startup separately from the
 * 10 ms per request, and building it cost ~10 ms of an isolate's first sign-in. Nothing here touches the network
 * (not allowed at startup); if anything fails, the first request builds it instead.
 */
export async function warmUp(raw: unknown): Promise<void> {
  const env = checkEnv(raw as RawEnv);
  if (!env) return;
  try {
    await authFor(env, httpDb(env)).$context;
  } catch (e) {
    console.error("astro-api: warm-up skipped", e instanceof Error ? e.name : "error");
  }
}
await warmUp(startupEnv);

/** Everything under /api comes here; the pages are static files served before the Worker runs. */
export function handle(request: Request, env: RawEnv, ctx: ExecutionContext): Response | Promise<Response> {
  return app.fetch(request, env, ctx);
}

/** The queue's settings: the pipeline's, plus queueing the next sweep. */
export type QueueDeps = PipelineDeps & { sendSweep: (delaySeconds: number) => Promise<void> };

/** The pipeline's settings for one run (queue message or sweep), or null when paid readings aren't set up. */
export function pipelineDeps(raw: RawEnv, outFetch: typeof fetch = (...a) => fetch(...a)): QueueDeps | null {
  const env = checkEnv(raw);
  if (!env?.paid) return null;
  const db = httpDb(env);
  const mailer = createMailer({ driver: env.MAIL_DRIVER, from: env.EMAIL_FROM, apiKey: env.RESEND_API_KEY, db });
  const paid = env.paid;
  return {
    db,
    fetch: outFetch,
    now: () => new Date(),
    masterKey: paid.aiMasterKey,
    gatewayUrl: paid.gatewayUrl,
    ziweiKey: env.ziweiKey,
    ai: raw.AI,
    send: async (m, opts) => void (await paid.readings.send(m, opts)),
    sendMany: async (ms) => void (await paid.readings.sendBatch(ms.map((body) => ({ body })))),
    mail: (m) => mailer.send(m),
    appUrl: env.APP_URL,
    stripeFor: stripeForEnv(paid, outFetch),
    tellPartner: partnerTeller(raw.METADOSI, raw.PARTNER_METADOSI_KEY),
    sendSweep: async (delaySeconds) => void (await paid.readings.send({ kind: "sweep" }, { delaySeconds }))
  };
}

/**
 * Paid readings' queue (batch size 1): one step of one reading, or the sweep. A failed step is retried. There is no
 * cron trigger (Workers Free allows 5 per account): each sweep queues the next one 5 minutes later, first, so a
 * failing sweep doesn't end the chain; claiming the lease drops duplicates, and app activity restarts a lost chain.
 */
export const queue = (batch: MessageBatch<QueueMessage>, env: RawEnv): Promise<void> => handleQueue(batch, pipelineDeps(env));

export async function handleQueue(batch: MessageBatch<QueueMessage>, deps: QueueDeps | null): Promise<void> {
  for (const m of batch.messages) {
    if (!deps) {
      m.retry({ delaySeconds: 60 });
      continue;
    }
    if ("kind" in m.body) {
      try {
        const now = new Date();
        if (await claimSweep(deps.db, now)) {
          await deps.sendSweep(SWEEP_EVERY_S);
          console.log("astro-api: sweep", JSON.stringify(await sweep(deps, now)));
          // Paused AI services get a small test, so AI sales resume by themselves once they work again.
          console.log("astro-api: retested", await retestPaused(deps, now));
          // The first sweep after the day's AI spend reaches the cap emails the owner (once a day).
          if (await alertCap(deps, now)) console.log("astro-api: AI spending cap reached");
          // Held cards of delivered readings (and holds about to run out) are charged.
          console.log("astro-api: charged", await captureDue(deps, now));
        }
      } catch (e) {
        console.error("astro-api: sweep failed", e instanceof Error ? e.name : "error");
      }
      m.ack();
      continue;
    }
    try {
      await runStep(deps, m.body);
      m.ack();
    } catch (e) {
      // The step and reading only: never the question, drafts or meanings.
      console.error("astro-api: reading step failed", m.body.step, m.body.readingId, e instanceof Error ? e.name : "error");
      m.retry({ delaySeconds: 30 });
    }
  }
}

export { TarotPartner } from "./partner";

export default { fetch: handle, queue } satisfies ExportedHandler<RawEnv, QueueMessage>;
