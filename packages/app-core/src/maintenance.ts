import { catalogue } from "@astro/copy";
import { createDb, rowsOf, sql, type AnyDb } from "@astro/db";

export interface MaintenanceState {
  on: boolean;
  title: string;
  body: string;
}

/** Not paused, with the default notice: the answer before the first read and whenever reads fail. */
export const NOT_PAUSED: MaintenanceState = { on: false, title: catalogue["app.maintenance.title"].default, body: catalogue["app.maintenance.body"].default };

/**
 * The database's own reason for a failed query (Drizzle's message only names the query). Postgres messages hold no
 * passwords; the query parameters are left out.
 */
export function describeDbError(e: unknown): string {
  const cause = e instanceof Error ? (e.cause as { code?: string; message?: string } | undefined) : undefined;
  const head = e instanceof Error ? (e.message.split("\n")[0] ?? "") : String(e);
  return cause?.message ? `${head} | cause: ${cause.code ? `${cause.code} ` : ""}${cause.message}` : head;
}

/**
 * A per-isolate check of whether the owner has paused the app. It re-reads at most once per `ttlSeconds`;
 * requests arriving together share one read; a read that takes longer than `timeoutMs` or fails leaves the last
 * answer (or "off") standing, so a slow or broken database never holds up pages or shows everyone the notice.
 */
export function makeMaintenanceCheck<V = boolean>(read: () => Promise<V>, initial: V = false as V) {
  let cached: { on: V; at: number } | null = null;
  let inFlight: Promise<V> | null = null;
  /** Whether the last answer is recent enough to use. */
  // An answer dated in the future (the clock moved back) counts as out of date.
  const age = (now: () => number) => (cached ? now() - cached.at : Infinity);
  const fresh = (ttlSeconds: number, now: () => number = Date.now) => age(now) >= 0 && age(now) < ttlSeconds * 1000;
  /** Keeps an answer read elsewhere (in a combined query), as a read here would. */
  const remember = (on: V, now: () => number = Date.now) => {
    cached = { on, at: now() };
  };
  return Object.assign(async function isMaintenance(ttlSeconds: number, timeoutMs: number, now: () => number = Date.now): Promise<V> {
    if (cached && fresh(ttlSeconds, now)) return cached.on;
    if (!inFlight) {
      const startedAt = now();
      inFlight = read()
        .then((on) => {
          cached = { on, at: startedAt };
          return on;
        })
        .catch((e: unknown) => {
          console.error("maintenance check failed", describeDbError(e));
          cached = { on: cached?.on ?? initial, at: startedAt };
          return cached.on;
        })
        .finally(() => {
          inFlight = null;
        });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fallback = new Promise<V>((resolve) => {
      timer = setTimeout(() => resolve(cached?.on ?? initial), timeoutMs);
    });
    try {
      return await Promise.race([inFlight, fallback]);
    } finally {
      clearTimeout(timer);
    }
  }, { fresh, remember });
}

/** Reads the flag and the notice's published wording in one query, with a short-lived client. */
/** Whether the owner has paused the app, with the notice to show, read through a client the caller already has. */
export async function readMaintenanceWith(db: AnyDb): Promise<MaintenanceState> {
  const [row] = rowsOf<{ flag: unknown; title: string | null; body: string | null }>(
    await db.execute(sql`
      select (select value from app_setting where key = 'maintenance_mode') as flag,
             v.snapshot->>'app.maintenance.title' as title, v.snapshot->>'app.maintenance.body' as body
      from (select 1) one left join lateral (select snapshot from text_version where kind = 'app' and locale = 'en' order by id desc limit 1) v on true`)
  );
  return { on: row?.flag === true, title: row?.title ?? NOT_PAUSED.title, body: row?.body ?? NOT_PAUSED.body };
}

const parsed = (v: unknown): Record<string, string> => (typeof v === "string" ? JSON.parse(v) : (v ?? {})) as Record<string, string>;

type Wording = { app: Record<string, string>; meanings: Record<string, string> };

/**
 * The maintenance state and the newest published app and card-meaning wording in both languages: what a fresh
 * isolate's first page needs, in one query instead of five.
 */
export async function readSiteStateWith(db: AnyDb): Promise<{ maintenance: MaintenanceState; ziwei: boolean; numbers: boolean; en: Wording; zh: Wording }> {
  const newest = (kind: string, locale: string) => sql`(select snapshot from text_version where kind = ${kind} and locale = ${locale} order by id desc limit 1)`;
  const [row] = rowsOf<{ flag: unknown; ziwei: unknown; numbers: unknown; app: unknown; meanings: unknown; app_zh: unknown; meanings_zh: unknown }>(
    await db.execute(sql`
      select (select value from app_setting where key = 'maintenance_mode') as flag,
             (select value from app_setting where key = 'ziwei_enabled') as ziwei,
             (select value from app_setting where key = 'numbers_enabled') as numbers,
             ${newest("app", "en")} as app, ${newest("meanings", "en")} as meanings,
             ${newest("app", "zh")} as app_zh, ${newest("meanings", "zh")} as meanings_zh`)
  );
  const app = parsed(row?.app);
  const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
  const flag = json(row?.flag);
  return {
    maintenance: { on: flag === true, title: app["app.maintenance.title"] ?? NOT_PAUSED.title, body: app["app.maintenance.body"] ?? NOT_PAUSED.body },
    ziwei: json(row?.ziwei) === true,
    numbers: json(row?.numbers) === true,
    en: { app, meanings: parsed(row?.meanings) },
    zh: { app: parsed(row?.app_zh), meanings: parsed(row?.meanings_zh) }
  };
}

export async function readMaintenance(connectionString: string): Promise<MaintenanceState> {
  const db = createDb(connectionString);
  try {
    return await readMaintenanceWith(db);
  } finally {
    await db.$client.end({ timeout: 1 }).catch(() => {});
  }
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A self-contained page for the 503 response: no scripts, no app shell, nothing that needs the database. */
export function maintenanceHtml({ title, body }: { title: string; body: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)} · Astro</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#06080F;color:#E6ECF5;font-family:Geist,system-ui,-apple-system,'Segoe UI',sans-serif;padding:24px;box-sizing:border-box}main{max-width:440px;text-align:center;display:flex;flex-direction:column;gap:12px}h1{margin:0;font:600 30px/1.2 Geist,system-ui,-apple-system,'Segoe UI',sans-serif;letter-spacing:-0.03em}p{margin:0;color:#A9B4C8;line-height:1.6}svg{margin:0 auto}</style></head>
<body><main><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="10.5" ry="4.6" fill="none" stroke="#8CB2FF" stroke-width="1.4" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="3.6" fill="#E9B44C"/><circle cx="20.6" cy="6.7" r="1.6" fill="#E6ECF5"/></svg><h1>${escape(title)}</h1><p>${escape(body)}</p></main></body></html>`;
}
