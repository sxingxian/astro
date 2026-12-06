import { and, asc, eq, schema, sql, type Db } from "@astro/db";
import { addSpend, decryptKey, encryptKey, HttpError, testService, validateRoles, type AiRole, type Failure, type Provider, type RoleService, type Slot, type WorkersAi } from "@astro/server";

/** What the portal may show about a service. Never the key or its ciphertext. */
export interface PublicService {
  id: string;
  provider: Provider;
  name: string;
  company: string;
  baseUrl: string | null;
  model: string;
  keyLast4: string | null;
  enabled: boolean;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastError: string | null;
  lastErrorAt: Date | null;
  cooldownUntil: Date | null;
  priceInMicro: number;
  priceOutMicro: number;
}

const PUBLIC = {
  id: schema.aiService.id,
  provider: schema.aiService.provider,
  name: schema.aiService.name,
  company: schema.aiService.company,
  baseUrl: schema.aiService.baseUrl,
  model: schema.aiService.model,
  keyLast4: schema.aiService.keyLast4,
  enabled: schema.aiService.enabled,
  lastTestAt: schema.aiService.lastTestAt,
  lastTestOk: schema.aiService.lastTestOk,
  lastError: schema.aiService.lastError,
  lastErrorAt: schema.aiService.lastErrorAt,
  cooldownUntil: schema.aiService.cooldownUntil,
  priceInMicro: schema.aiService.priceInMicro,
  priceOutMicro: schema.aiService.priceOutMicro
};

export const listServices = (db: Db): Promise<PublicService[]> => db.select(PUBLIC).from(schema.aiService).orderBy(asc(schema.aiService.name)) as Promise<PublicService[]>;
export const listSlots = (db: Db): Promise<Slot[]> =>
  db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot).orderBy(schema.aiRoleSlot.role, schema.aiRoleSlot.position);

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

/** An "Other service" address: https on port 443, a real hostname (no IP addresses, no localhost or internal names). */
export function validateBaseUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new HttpError(400, "invalid_base_url");
  }
  const host = u.hostname.toLowerCase();
  const internal = host === "localhost" || /\.(localhost|local|internal|home|lan)$/.test(host) || !host.includes(".");
  if (u.protocol !== "https:" || (u.port !== "" && u.port !== "443") || IPV4.test(host) || host.startsWith("[") || internal || u.username || u.password || u.search || u.hash) {
    throw new HttpError(400, "invalid_base_url");
  }
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

export interface ServiceInput {
  provider: Provider;
  name: string;
  company: string;
  model: string;
  baseUrl?: string | null;
  enabled: boolean;
  /** USD per million tokens, in and out. */
  priceIn?: number;
  priceOut?: number;
}

/** USD per million tokens as stored: millionths of a dollar. */
const prices = (i: ServiceInput) => ({ priceInMicro: Math.round((i.priceIn ?? 0) * 1_000_000), priceOutMicro: Math.round((i.priceOut ?? 0) * 1_000_000) });

/**
 * Adds a service with its key, encrypted with the row id bound in. Workers AI has no key (it runs through the
 * Worker's own binding), so it's stored without one. The caller has checked a fresh code.
 */
export async function addService(db: Db, actorId: string, input: ServiceInput, key: string | null, masterHex: string): Promise<{ id: string; last4: string | null }> {
  const id = crypto.randomUUID();
  const baseUrl = input.provider === "openai_compatible" ? validateBaseUrl(input.baseUrl ?? "") : null;
  if (input.provider === "workers_ai") {
    if (key) throw new HttpError(400, "no_key_needed");
    await db.insert(schema.aiService).values({ id, provider: input.provider, name: input.name, company: input.company, model: input.model, baseUrl, enabled: input.enabled, ...prices(input), updatedBy: actorId });
    return { id, last4: null };
  }
  if (!key) throw new HttpError(400, "key_required");
  const box = await encryptKey(masterHex, key, id);
  const last4 = key.slice(-4);
  await db.insert(schema.aiService).values({ id, provider: input.provider, name: input.name, company: input.company, model: input.model, baseUrl, enabled: input.enabled, ...prices(input), keyCiphertext: Buffer.from(box.ciphertext), keyIv: Buffer.from(box.iv), keyLast4: last4, updatedBy: actorId });
  return { id, last4 };
}

/** Edits everything but the key. Changing the provider, address or model means it must pass a test again. */
export async function updateService(db: Db, actorId: string, id: string, input: ServiceInput): Promise<void> {
  const [cur] = await db.select({ provider: schema.aiService.provider, baseUrl: schema.aiService.baseUrl, model: schema.aiService.model }).from(schema.aiService).where(eq(schema.aiService.id, id));
  if (!cur) throw new HttpError(404, "not_found");
  if (cur.provider !== input.provider) throw new HttpError(400, "provider_fixed");
  const baseUrl = input.provider === "openai_compatible" ? validateBaseUrl(input.baseUrl ?? "") : null;
  const retest = baseUrl !== cur.baseUrl || input.model !== cur.model;
  await db
    .update(schema.aiService)
    .set({ name: input.name, company: input.company, model: input.model, baseUrl, enabled: input.enabled, ...prices(input), updatedBy: actorId, updatedAt: new Date(), ...(retest ? { lastTestOk: null, lastError: null, lastErrorAt: null } : {}) })
    .where(eq(schema.aiService.id, id));
}

/** Replaces the key. It must pass a test again. The caller has checked a fresh code. */
export async function replaceKey(db: Db, actorId: string, id: string, key: string, masterHex: string): Promise<{ provider: Provider; name: string; last4: string }> {
  const [cur] = await db.select({ provider: schema.aiService.provider, name: schema.aiService.name }).from(schema.aiService).where(eq(schema.aiService.id, id));
  if (!cur) throw new HttpError(404, "not_found");
  if (cur.provider === "workers_ai") throw new HttpError(400, "no_key_needed");
  const box = await encryptKey(masterHex, key, id);
  const last4 = key.slice(-4);
  await db
    .update(schema.aiService)
    .set({ keyCiphertext: Buffer.from(box.ciphertext), keyIv: Buffer.from(box.iv), keyLast4: last4, lastTestOk: null, lastError: null, lastErrorAt: null, cooldownUntil: null, updatedBy: actorId, updatedAt: new Date() })
    .where(eq(schema.aiService.id, id));
  return { ...cur, last4 };
}

const ROLE_LABEL: Record<AiRole, string> = { writer: "Writer", checker_1: "Checker 1", checker_2: "Checker 2" };

/**
 * Deletes a service and its stored key. Its role spots go with it (the slots cascade), leaving those spots empty
 * until the owner picks another service. Readings already using it move to their next fallback. Returns what the
 * audit and the owner's email need, including which spots were emptied ("Writer · Main").
 */
export async function deleteService(db: Db, id: string): Promise<{ provider: Provider; name: string; company: string; model: string; spots: string[] }> {
  const [cur] = await db.select({ provider: schema.aiService.provider, name: schema.aiService.name, company: schema.aiService.company, model: schema.aiService.model }).from(schema.aiService).where(eq(schema.aiService.id, id));
  if (!cur) throw new HttpError(404, "not_found");
  const slots = await db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position }).from(schema.aiRoleSlot).where(eq(schema.aiRoleSlot.serviceId, id)).orderBy(schema.aiRoleSlot.role, schema.aiRoleSlot.position);
  await db.delete(schema.aiService).where(eq(schema.aiService.id, id));
  const spots = slots.map((s) => `${ROLE_LABEL[s.role as AiRole]} · ${s.position === 0 ? "Main" : `Fallback ${s.position}`}`);
  return { ...cur, spots };
}

const TESTS_PER_HOUR = 10;

/** At most 10 connection tests an hour per owner, so the button can't run up a provider bill. */
export async function takeTestSlot(db: Db, userId: string, now = Date.now()): Promise<boolean> {
  const key = `astro-ai-test:${userId}`;
  const windowStart = now - 3600_000;
  const [row] = await db
    .insert(schema.rateLimit)
    .values({ id: key, key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: schema.rateLimit.key,
      set: {
        count: sql`case when ${schema.rateLimit.lastRequest} < ${windowStart} then 1 else ${schema.rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${schema.rateLimit.lastRequest} < ${windowStart} then ${now} else ${schema.rateLimit.lastRequest} end`
      }
    })
    .returning({ count: schema.rateLimit.count });
  return (row?.count ?? 0) <= TESTS_PER_HOUR;
}

/** Decrypts the key, sends one 5-token request, and records the result on the service. */
export async function runTest(db: Db, id: string, deps: { masterHex: string; gatewayUrl: string; fetchFn: typeof fetch; ai?: WorkersAi }): Promise<{ ok: boolean; ms: number; error?: string; failure?: Failure }> {
  const [s] = await db.select().from(schema.aiService).where(eq(schema.aiService.id, id));
  if (!s) throw new HttpError(404, "not_found");
  let key = "";
  if (s.provider !== "workers_ai") {
    if (!s.keyCiphertext || !s.keyIv) throw new HttpError(409, "no_key");
    key = await decryptKey(deps.masterHex, { ciphertext: new Uint8Array(s.keyCiphertext), iv: new Uint8Array(s.keyIv) }, s.id);
  }
  const r = await testService({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: s.timeoutMs }, key, deps.fetchFn, deps.gatewayUrl, deps.ai);
  await addSpend(db, s, r.usage, new Date()); // a test's few tokens count toward the daily cap too
  await db
    .update(schema.aiService)
    .set({ lastTestAt: new Date(), lastTestOk: r.ok, lastError: r.ok ? null : `${r.failure}: ${r.error ?? ""}`.slice(0, 300), ...(r.ok ? { cooldownUntil: null } : {}) })
    .where(eq(schema.aiService.id, id));
  return r;
}

/** Replaces every role slot, if the new setup passes validateRoles. Returns its warnings. */
export async function saveRoles(db: Db, slots: Slot[]): Promise<{ ok: boolean; errors: string[]; warnings: string[] }> {
  const services: RoleService[] = await db.select({ id: schema.aiService.id, name: schema.aiService.name, company: schema.aiService.company, enabled: schema.aiService.enabled, lastTestOk: schema.aiService.lastTestOk, cooldownUntil: schema.aiService.cooldownUntil }).from(schema.aiService);
  const result = validateRoles(slots, services);
  if (!result.ok) return result;
  await db.transaction(async (tx) => {
    await tx.delete(schema.aiRoleSlot).where(sql`true`);
    await tx.insert(schema.aiRoleSlot).values(slots);
  });
  return result;
}

export type { AiRole };
export const ownerEmail = async (db: Db): Promise<string | null> =>
  (await db.select({ email: schema.user.email }).from(schema.staffRole).innerJoin(schema.user, eq(schema.user.id, schema.staffRole.userId)).where(and(eq(schema.staffRole.role, "owner"), sql`${schema.staffRole.revokedAt} is null`)))[0]?.email ?? null;
