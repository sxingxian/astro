import { runBatch, type AnyDb } from "@astro/db";
import { createHttpDb } from "@astro/db/http";
import { listServices, listSlots } from "@astro/server/ai/listing";
import { validateRoles } from "@astro/server/ai/roles";
import { spendTodayQuery } from "@astro/server/ai/spend";
import { can } from "@astro/server/roles";
import { parseSettings, settingsQuery } from "@astro/server/settings";
import { securityHeaders } from "@astro/server/csp";
import { neonConfig } from "@neondatabase/serverless";
import { Hono } from "hono";
import { LinearRouter } from "hono/router/linear-router";
import { checkEnv, type AppEnv, type Env } from "./env";
import { who } from "./staff";



export interface Deps {
  db?: (env: Env) => AnyDb;
  now?: () => number;
}

// One HTTPS client per isolate: it holds no connection.
const clients = new Map<string, AnyDb>();
function httpDb(env: Env): AnyDb {
  if (env.NEON_FETCH_ENDPOINT) neonConfig.fetchEndpoint = env.NEON_FETCH_ENDPOINT;
  let client = clients.get(env.DATABASE_URL);
  if (!client) clients.set(env.DATABASE_URL, (client = createHttpDb(env.DATABASE_URL)));
  return client;
}

const AI_LIMITS = ["ai_max_tokens", "ai_temperature", "ai_timeout_seconds", "ai_daily_cap_usd", "ai_per_person_per_day"] as const;

/** The portal's data Worker. Stage 0: health and the AI settings screen's data, to measure CPU on Cloudflare. */
export function createApp({ db = httpDb, now = Date.now }: Deps = {}) {
  // LinearRouter: no route table to compile on an isolate's first request.
  const app = new Hono<AppEnv>({ router: new LinearRouter() }).basePath("/admin/api/v2");

  app.use("*", async (c, next) => {
    await next();
    for (const [k, v] of Object.entries(securityHeaders)) c.res.headers.set(k, v);
    c.res.headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    c.res.headers.set("X-Robots-Tag", "noindex");
    c.res.headers.set("Cache-Control", "no-store");
  });
  app.use("*", async (c, next) => {
    const env = checkEnv(c.env);
    if (!env) return c.json({ error: "misconfigured" }, 500);
    c.set("env", env);
    c.set("db", () => db(env));
    c.set("now", now);
    await next();
  });

  app.get("/health", (c) => c.json({ ok: true }));

  /** Everything the AI settings screen shows, in one database request (or two when the pass is refreshed). */
  app.get("/ai", async (c) => {
    const staff = await who(c);
    if (!staff) return c.json({ error: "signed_out" }, 401);
    if (!staff.twoFactor) return c.json({ error: "two_step_required" }, 403);
    if (!can(staff.role, "ai.edit")) return c.json({ error: "forbidden" }, 403);
    const d = c.get("db")();
    const [services, slots, settingRows, spend] = await runBatch(d, [listServices(d), listSlots(d), settingsQuery(d, AI_LIMITS), spendTodayQuery(d, new Date(c.get("now")()))] as const);
    const readiness = validateRoles(slots, services);
    const companies = new Set(slots.map((s) => services.find((x) => x.id === s.serviceId)?.company.trim().toLowerCase())).size;
    return c.json({ services, slots, readiness: { ...readiness, companies }, limits: parseSettings(settingRows, AI_LIMITS), spentToday: Number(spend[0]?.micro ?? 0) });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((e, c) => {
    console.error("astro-admin-api:", e instanceof Error ? e.message : e);
    return c.json({ error: "server_error" }, 500);
  });
  return app;
}

const app = createApp();
export default { fetch: app.fetch };
