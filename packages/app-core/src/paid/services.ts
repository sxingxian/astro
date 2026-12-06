import { eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { addSpend, capReached, decryptKey, generate, ownerCapEmail, pickServices, spendDay, spendToday, testService, usd, validateRoles, type Failure, type Mail, type RoleService, type Slot, type WorkersAi } from "@astro/server";
import { emailWording } from "../copy";

/** The AI services behind one paid reading or challenge: one per role, three different companies. */
export type Role = "writer" | "checker_1" | "checker_2";
export type Services = Record<Role, { id: string; company: string }>;

export const MAX_TRIES = 3;
/** The least room a paid reading's reply gets, thinking included. */
export const MIN_TOKENS = 4000;
/** How long a failing service is skipped: a busy or slow one briefly, one out of credit or with a bad key for an hour. */
const COOLDOWN_MS: Record<Failure, number> = { timeout: 5 * 60_000, server: 5 * 60_000, quota: 60 * 60_000, auth: 60 * 60_000, other: 0 };

/** AI refunds that mean the AI couldn't deliver. Two of them in this long, since every service last tested fine, stop sales. */
const BAD_REFUNDS = ["no_service", "checks_failed", "stuck"] as const;
const BREAKER_MS = 6 * 60 * 60_000;
export const BREAKER_AT = 2;
/** How often a paused service is tested again by the sweep. */
const RETEST_MS = 15 * 60_000;
/** Stands for "until it passes a test": far beyond any real rest. */
const UNTIL_TESTED = new Date(8.64e15);

/**
 * Whether paid AI work can start now: the roles are set up, one service per role is usable, and the safety stop
 * isn't on. Selling stops before a reading would fail, so nobody pays for a refund.
 */
export async function aiReady(db: AnyDb, now: Date): Promise<boolean> {
  const [services, refunds, capped] = await Promise.all([servicesReady(db, now), badRefunds(db, now), capReached(db, now)]);
  return services && refunds < BREAKER_AT && !capped;
}

/** The services half of aiReady: roles set up and one usable service per role, ignoring the safety stop. */
export async function servicesReady(db: AnyDb, now: Date): Promise<boolean> {
  const { slots, services } = await roleSetup(db);
  return validateRoles(slots, services).ok && pickServices(slots, services, now) !== null;
}

/**
 * The role setup. A service that failed inside a paid reading after its last test counts as resting until it passes
 * a test again (by hand in AI settings, or the sweep's retest), so the next reading never starts on it.
 */
async function roleSetup(db: AnyDb) {
  const [slots, rows] = await Promise.all([
    db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot),
    db.select({ id: schema.aiService.id, name: schema.aiService.name, company: schema.aiService.company, enabled: schema.aiService.enabled, lastTestOk: schema.aiService.lastTestOk, cooldownUntil: schema.aiService.cooldownUntil, lastTestAt: schema.aiService.lastTestAt, lastErrorAt: schema.aiService.lastErrorAt }).from(schema.aiService)
  ]);
  const services = rows.map(({ lastTestAt, lastErrorAt, ...s }) => ({ ...s, cooldownUntil: failedSinceTest(lastTestAt, lastErrorAt) ? UNTIL_TESTED : s.cooldownUntil }));
  return { slots: slots as Slot[], services: services as RoleService[] };
}
const failedSinceTest = (testAt: Date | null, errorAt: Date | null) => Boolean(errorAt && (!testAt || errorAt > testAt));

/**
 * AI readings bought in the last 6 hours and refunded because the AI couldn't deliver, after the moment every service
 * in a role last tested fine (so a full set of passing tests resets the stop).
 */
export async function badRefunds(db: AnyDb, now: Date): Promise<number> {
  const since = new Date(now.getTime() - BREAKER_MS).toISOString();
  const [row] = rowsOf<{ n: number }>(
    await db.execute(sql`
      select count(*)::int as n from paid_reading p
      where p.kind = 'ai' and p.status in ('refunding', 'refunded') and p.refund_reason in (${sql.join(BAD_REFUNDS.map((r) => sql`${r}`), sql`, `)})
        and p.paid_at > ${since}::timestamptz
        and p.paid_at > coalesce((
          select case when bool_and(s.last_test_ok) then min(s.last_test_at) end
          from ai_service s where s.id in (select service_id from ai_role_slot)), '-infinity'::timestamptz)`)
  );
  return Number(row?.n ?? 0);
}

/**
 * The sweep's retest: services in a role that failed in a reading or their last test get one small test every 15
 * minutes, so AI sales come back by themselves once they're healthy. While the safety stop is on, every service in a
 * role is retested, so one full set of passes resets it. At most 3 tests a run, a few tokens each.
 */
export async function retestPaused(deps: { db: AnyDb; fetch: typeof fetch; masterKey: string; gatewayUrl: string; ai?: WorkersAi }, now: Date): Promise<number> {
  const { db } = deps;
  const stopped = (await badRefunds(db, now)) >= BREAKER_AT;
  const due = new Date(now.getTime() - RETEST_MS);
  const rows = await db
    .select()
    .from(schema.aiService)
    .where(sql`${schema.aiService.enabled} and ${schema.aiService.id} in (select service_id from ai_role_slot)
      and (${schema.aiService.lastTestAt} is null or ${schema.aiService.lastTestAt} < ${due.toISOString()}::timestamptz)
      and (${stopped} or ${schema.aiService.lastTestOk} is not true or (${schema.aiService.lastErrorAt} is not null and (${schema.aiService.lastTestAt} is null or ${schema.aiService.lastErrorAt} > ${schema.aiService.lastTestAt})))`)
    .orderBy(schema.aiService.lastTestAt)
    .limit(3);
  for (const s of rows) {
    let key = "";
    if (s.provider !== "workers_ai") {
      if (!s.keyCiphertext || !s.keyIv) continue;
      key = await decryptKey(deps.masterKey, { ciphertext: new Uint8Array(s.keyCiphertext), iv: new Uint8Array(s.keyIv) }, s.id);
    }
    const r = await testService({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: s.timeoutMs }, key, deps.fetch, deps.gatewayUrl, deps.ai);
    await addSpend(db, s, r.usage, now);
    await db
      .update(schema.aiService)
      .set({ lastTestAt: now, lastTestOk: r.ok, lastError: r.ok ? null : `${r.failure}: ${r.error ?? ""}`.slice(0, 300), ...(r.ok ? { cooldownUntil: null } : {}) })
      .where(eq(schema.aiService.id, s.id));
  }
  return rows.length;
}

export async function choose(db: AnyDb, now: Date): Promise<Services | null> {
  const { slots, services } = await roleSetup(db);
  const picked = pickServices(slots, services, now);
  if (!picked) return null;
  const company = (id: string) => services.find((s) => s.id === id)!.company;
  return { writer: { id: picked.writer, company: company(picked.writer) }, checker_1: { id: picked.checker_1, company: company(picked.checker_1) }, checker_2: { id: picked.checker_2, company: company(picked.checker_2) } };
}

/** The role's next usable service from a company the reading's other roles don't use. */
export async function fallback(db: AnyDb, current: Services, role: Role, now: Date): Promise<Services | null> {
  const { slots, services } = await roleSetup(db);
  const taken = new Set((Object.keys(current) as Role[]).filter((k) => k !== role).map((k) => current[k].company.trim().toLowerCase()));
  const next = slots
    .filter((s) => s.role === role)
    .sort((a, b) => a.position - b.position)
    .map((s) => services.find((x) => x.id === s.serviceId))
    .find((s): s is RoleService => Boolean(s && s.enabled && s.id !== current[role].id && !(s.cooldownUntil && s.cooldownUntil > now) && !taken.has(s.company.trim().toLowerCase())));
  return next ? { ...current, [role]: { id: next.id, company: next.company } } : null;
}

/** A failed try: why, in a short line that never holds the reply itself. A reply in the wrong shape counts as "unusable". */
export type FailedTry = { failure: Failure | "unusable"; error: string };
export const failedTry = (out: { ok: true } | { ok: false; failure: Failure; error: string }): FailedTry =>
  out.ok ? { failure: "unusable", error: "The reply wasn't in the shape asked for (it may have run out of room)." } : { failure: out.failure, error: out.error.slice(0, 200) };

/** Seconds before the same service is tried again when no other company is free. */
const RETRY_S = 20;

/**
 * After a failed try: the role's fallback from a company the reading doesn't use yet; failing that, the same service
 * again when the failure may pass (busy, slow, or a reply in the wrong shape). Out of credit or a bad key: null.
 */
export async function nextTry(db: AnyDb, current: Services, role: Role, now: Date, f: FailedTry): Promise<{ services: Services; delaySeconds?: number } | null> {
  const swapped = await fallback(db, current, role, now);
  if (swapped) return { services: swapped };
  if (f.failure === "unusable") return { services: current };
  return f.failure === "quota" || f.failure === "auth" ? null : { services: current, delaySeconds: RETRY_S };
}

/** Records a failed try on the service (shown in AI settings until it's tested again) and rests it if needed. */
export async function coolDown(db: AnyDb, id: string, f: FailedTry, now: Date): Promise<void> {
  const ms = f.failure === "unusable" ? 0 : COOLDOWN_MS[f.failure];
  await db
    .update(schema.aiService)
    .set({ lastError: `${f.failure === "unusable" ? "other" : f.failure}: ${f.error}`.slice(0, 300), lastErrorAt: now, ...(ms ? { cooldownUntil: new Date(now.getTime() + ms) } : {}) })
    .where(eq(schema.aiService.id, id));
}

export async function serviceRow(db: AnyDb, id: string) {
  const [s] = await db
    .select({ id: schema.aiService.id, provider: schema.aiService.provider, model: schema.aiService.model, baseUrl: schema.aiService.baseUrl, keyCiphertext: schema.aiService.keyCiphertext, keyIv: schema.aiService.keyIv, maxTokens: schema.aiService.maxTokens, temperature: schema.aiService.temperature, timeoutMs: schema.aiService.timeoutMs, priceInMicro: schema.aiService.priceInMicro, priceOutMicro: schema.aiService.priceOutMicro })
    .from(schema.aiService)
    .where(eq(schema.aiService.id, id));
  return s ?? null;
}

/** One AI call for a reading, its cost added to the day's total (the spending cap). */
export async function call(deps: { db: AnyDb; fetch: typeof fetch; masterKey: string; gatewayUrl: string; ai?: WorkersAi }, s: NonNullable<Awaited<ReturnType<typeof serviceRow>>>, prompt: { system: string; user: string }) {
  // Workers AI runs through the Worker's own binding and has no key.
  let key = "";
  if (s.provider !== "workers_ai") {
    if (!s.keyCiphertext || !s.keyIv) return { ok: false as const, failure: "auth" as const, error: "no key" };
    key = await decryptKey(deps.masterKey, { ciphertext: s.keyCiphertext, iv: s.keyIv }, s.id);
  }
  // Paid readings need room for three paragraphs and a closing question, whatever the connection test used. Models
  // that think first (Gemini 2.5, gpt-oss) spend part of the limit thinking, so the floor leaves room for that too,
  // and a reply that long gets at least a minute (waiting costs a Worker no CPU time).
  const out = await generate({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: Math.max(s.timeoutMs, 60_000), maxTokens: Math.max(s.maxTokens, MIN_TOKENS), temperature: s.temperature }, key, deps.fetch, deps.gatewayUrl, prompt, deps.ai);
  await addSpend(deps.db, s, out.usage, new Date());
  return out;
}

/**
 * Emails the owner once a day, the first time the day's AI spend reaches the cap (the sweep checks every 5 minutes).
 * The day's row is marked first, so two sweeps never send it twice.
 */
export async function alertCap(deps: { db: AnyDb; mail: (m: Mail) => Promise<void> }, now: Date): Promise<boolean> {
  const { db } = deps;
  const { spent, cap } = await spendToday(db, now);
  if (!(spent > 0 && spent >= cap)) return false;
  const marked = await db
    .update(schema.aiSpend)
    .set({ alertedAt: now })
    .where(sql`${schema.aiSpend.day} = ${spendDay(now)} and ${schema.aiSpend.alertedAt} is null`)
    .returning({ day: schema.aiSpend.day });
  if (!marked.length) return false;
  const [owner] = rowsOf<{ email: string; locale: string }>(await db.execute(sql`select u.email, u.locale from "user" u join staff_role s on s.user_id = u.id where s.role = 'owner' and s.revoked_at is null limit 1`));
  if (owner) await deps.mail(ownerCapEmail(owner.email, usd(spent), usd(cap), await emailWording(db, owner.locale))).catch(() => console.error("astro-api: cap email not sent"));
  return true;
}
