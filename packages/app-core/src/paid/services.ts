import { eq, schema, type AnyDb } from "@astro/db";
import { decryptKey, generate, pickServices, validateRoles, type Failure, type RoleService, type Slot, type WorkersAi } from "@astro/server";

/** The AI services behind one paid reading or challenge: one per role, three different companies. */
export type Role = "writer" | "checker_1" | "checker_2";
export type Services = Record<Role, { id: string; company: string }>;

export const MAX_TRIES = 3;
/** The least room a paid reading's reply gets, thinking included. */
export const MIN_TOKENS = 4000;
/** How long a failing service is skipped: a busy or slow one briefly, one out of credit or with a bad key for an hour. */
const COOLDOWN_MS: Record<Failure, number> = { timeout: 5 * 60_000, server: 5 * 60_000, quota: 60 * 60_000, auth: 60 * 60_000, other: 0 };

/** Whether paid AI work can start now: the roles are set up and one service per role is usable. */
export async function aiReady(db: AnyDb, now: Date): Promise<boolean> {
  const { slots, services } = await roleSetup(db);
  return validateRoles(slots, services).ok && pickServices(slots, services, now) !== null;
}

async function roleSetup(db: AnyDb) {
  const [slots, services] = await Promise.all([
    db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot),
    db.select({ id: schema.aiService.id, name: schema.aiService.name, company: schema.aiService.company, enabled: schema.aiService.enabled, lastTestOk: schema.aiService.lastTestOk, cooldownUntil: schema.aiService.cooldownUntil }).from(schema.aiService)
  ]);
  return { slots: slots as Slot[], services: services as RoleService[] };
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
    .select({ id: schema.aiService.id, provider: schema.aiService.provider, model: schema.aiService.model, baseUrl: schema.aiService.baseUrl, keyCiphertext: schema.aiService.keyCiphertext, keyIv: schema.aiService.keyIv, maxTokens: schema.aiService.maxTokens, temperature: schema.aiService.temperature, timeoutMs: schema.aiService.timeoutMs })
    .from(schema.aiService)
    .where(eq(schema.aiService.id, id));
  return s ?? null;
}

export async function call(deps: { fetch: typeof fetch; masterKey: string; gatewayUrl: string; ai?: WorkersAi }, s: NonNullable<Awaited<ReturnType<typeof serviceRow>>>, prompt: { system: string; user: string }) {
  // Workers AI runs through the Worker's own binding and has no key.
  let key = "";
  if (s.provider !== "workers_ai") {
    if (!s.keyCiphertext || !s.keyIv) return { ok: false as const, failure: "auth" as const, error: "no key" };
    key = await decryptKey(deps.masterKey, { ciphertext: s.keyCiphertext, iv: s.keyIv }, s.id);
  }
  // Paid readings need room for three paragraphs and a closing question, whatever the connection test used. Models
  // that think first (Gemini 2.5, gpt-oss) spend part of the limit thinking, so the floor leaves room for that too,
  // and a reply that long gets at least a minute (waiting costs a Worker no CPU time).
  return generate({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: Math.max(s.timeoutMs, 60_000), maxTokens: Math.max(s.maxTokens, MIN_TOKENS), temperature: s.temperature }, key, deps.fetch, deps.gatewayUrl, prompt, deps.ai);
}
