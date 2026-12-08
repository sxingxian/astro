import { asc, schema, type AnyDb } from "@astro/db";
import type { Provider } from "./providers";
import type { Slot } from "./roles";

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

/** Every AI service, by name, without its key (a query: await it or put it in a batch). */
export const listServices = (db: Pick<AnyDb, "select">) => db.select(PUBLIC).from(schema.aiService).orderBy(asc(schema.aiService.name)) as unknown as Promise<PublicService[]>;

/** Every role slot, by role and position (a query: await it or put it in a batch). */
export const listSlots = (db: Pick<AnyDb, "select">) =>
  db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot).orderBy(schema.aiRoleSlot.role, schema.aiRoleSlot.position) as unknown as Promise<Slot[]>;
