import { eq, schema, type AnyDb } from "@astro/db";
import { decryptKey, generate, pickServices, validateRoles, type Failure, type RoleService, type Slot, type WorkersAi } from "@astro/server";

/** The AI services behind one paid reading or challenge: one per role, three different companies. */
export type Role = "writer" | "checker_1" | "checker_2";
export type Services = Record<Role, { id: string; company: string }>;

export const MAX_TRIES = 3;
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

export async function coolDown(db: AnyDb, id: string, failure: Failure, now: Date): Promise<void> {
  const ms = COOLDOWN_MS[failure];
  await db
    .update(schema.aiService)
    .set({ lastError: `${failure} during a paid reading`, ...(ms ? { cooldownUntil: new Date(now.getTime() + ms) } : {}) })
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
  // Paid readings need room for three paragraphs and a closing question, whatever the connection test used.
  return generate({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: s.timeoutMs, maxTokens: Math.max(s.maxTokens, 1200), temperature: s.temperature }, key, deps.fetch, deps.gatewayUrl, prompt, deps.ai);
}
