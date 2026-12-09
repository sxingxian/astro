import { and, desc, eq, gte, inArray, lt, schema, sql, type AnyDb, type Db } from "@astro/db";

/**
 * Every action the audit log records, with the only summary keys it may carry. Anything else is refused,
 * so keys, passwords and free text can't end up in the log. Later tasks add their actions here.
 */
export const AUDIT_ACTIONS = {
  "auth.sign_in": ["method", "country"],
  "team.invite": ["email", "role", "expiresAt"],
  "team.revoke": ["email", "role"],
  "team.role": ["email", "from", "to"],
  "team.remove": ["email", "role"],
  "team.accept": ["role"],
  "reader.offer": ["email", "reader", "portalRole", "expiresAt"],
  "reader.revoke_offer": ["email", "reader", "portalRole", "replacedBy"],
  "reader.add": ["email"],
  "reader.remove": ["email"],
  "reader.accept": ["reader", "portalRole"],
  "reader.log_export": ["rows"],
  "user.find": ["email", "found"],
  "user.disable": ["email"],
  "user.enable": ["email"],
  "user.reset_2fa": ["email"],
  "settings.change": ["setting", "value"],
  "ai.service_add": ["serviceId", "provider", "name", "company", "model"],
  "ai.service_update": ["serviceId", "provider", "name", "company", "model", "enabled"],
  "ai.key_change": ["serviceId", "provider", "last4"],
  "ai.service_delete": ["serviceId", "provider", "name", "company", "model", "spots"],
  "ai.test": ["serviceId", "ok", "ms", "failure"],
  "ai.roles": ["companies", "warning"],
  "audit.export": ["rows"],
  "text.publish": ["kind", "locale", "version", "changes"],
  "text.restore": ["kind", "locale", "version", "from"],
  "text.preview": ["kind", "locale"],
  "text.rebuild": ["version", "status"],
  "pricing.change": ["product", "spread", "currency", "mode", "from", "to"],
  "order.refund": ["readingId", "amount", "currency", "reason"],
  "reader.approve": ["readerId", "decision"],
  "reader.lock": ["readerId", "locked"],
  "reader.ziwei_approve": ["readerId"],
  "reader.ziwei_remove": ["readerId"],
  // Numbers Part B3: the points per layer.
  "numbers.draft": ["version"],
  "numbers.publish": ["version", "changes"],
  "numbers.discard": ["version"],
  "order.assign": ["readingId", "readerId"],
  "payout.mark": ["readerId", "month", "currency", "total"],
  "review.remove_comment": ["readerId", "stars"],
  "review.restore_comment": ["readerId", "stars"]
} as const satisfies Record<string, readonly string[]>;

export type AuditAction = keyof typeof AUDIT_ACTIONS;
type SummaryValue = string | number | boolean;
const MAX_VALUE = 200;

export interface AuditEntry {
  actorId: string | null;
  actorRole: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string;
  summary: Partial<Record<(typeof AUDIT_ACTIONS)[AuditAction][number], SummaryValue>>;
  ip?: string | null;
}

export class AuditSummaryError extends Error {}

async function hashIp(ip: string, secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + secret));
  return Buffer.from(digest).toString("hex").slice(0, 16);
}

/** Appends one entry. `secret` keys the IP hash (BETTER_AUTH_SECRET), so the log can link visits without storing IPs. */
export async function audit(db: AnyDb, entry: AuditEntry, secret: string): Promise<void> {
  await (await auditInsert(db, entry, secret)).query;
}

/**
 * The checked insert for one entry, not yet run: hand it to `runInOrder` to save it in the same HTTPS transaction as
 * the change it records. Refuses unknown actions and summary keys exactly as `audit` does. Wrapped in an object, because
 * an async function would run a returned query builder (it is thenable).
 */
export async function auditInsert(db: AnyDb, entry: AuditEntry, secret: string) {
  const allowed: readonly string[] = AUDIT_ACTIONS[entry.action];
  if (!allowed) throw new AuditSummaryError(`unknown action ${entry.action}`);
  const summary: Record<string, SummaryValue> = {};
  for (const [k, v] of Object.entries(entry.summary)) {
    if (!allowed.includes(k)) throw new AuditSummaryError(`${entry.action} can't record "${k}"`);
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") throw new AuditSummaryError(`${entry.action}.${k} is not a plain value`);
    // Long text is shortened, never refused: a long input must not be a way to skip the log.
    summary[k] = typeof v === "string" && v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE - 1)}…` : v;
  }
  const ipHash = entry.ip ? await hashIp(entry.ip, secret) : null;
  const query = db.insert(schema.auditLog).values({
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId?.slice(0, MAX_VALUE),
    summary,
    ipHash
  });
  return { query };
}

/**
 * Runs a change and writes its audit entry in one transaction: if either fails, neither happens. `fn` gets the
 * transaction and returns its result with the entry to write.
 */
export async function withAudit<T>(db: Db, secret: string, fn: (tx: Db) => Promise<{ value: T; entry: AuditEntry }>): Promise<T> {
  return db.transaction(async (tx) => {
    const { value, entry } = await fn(tx as unknown as Db);
    await audit(tx as unknown as Db, entry, secret);
    return value;
  });
}

export interface AuditFilter {
  actorId?: string;
  actions?: string[];
  /** Inclusive. */
  from?: Date;
  /** Exclusive. */
  to?: Date;
  /** The last id of the previous page. */
  cursor?: number;
}

export interface AuditRow {
  id: number;
  at: Date;
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  summary: Record<string, SummaryValue>;
}

export const AUDIT_PAGE = 50;

/** Newest first, `limit` at a time (50 on screen; the CSV export asks for more). */
export async function listAudit(db: Db, f: AuditFilter, limit = AUDIT_PAGE): Promise<{ entries: AuditRow[]; nextCursor: number | null }> {
  const t = schema.auditLog;
  const rows = await db
    .select({ id: t.id, at: t.at, actorId: t.actorId, actorEmail: schema.user.email, actorRole: t.actorRole, action: t.action, entity: t.entity, entityId: t.entityId, summary: t.summary })
    .from(t)
    .leftJoin(schema.user, eq(schema.user.id, t.actorId))
    .where(
      and(
        f.actorId ? eq(t.actorId, f.actorId) : undefined,
        // An empty list means "a group with no actions yet": nothing matches.
        f.actions ? (f.actions.length ? inArray(t.action, f.actions) : sql`false`) : undefined,
        f.from ? gte(t.at, f.from) : undefined,
        f.to ? lt(t.at, f.to) : undefined,
        f.cursor ? lt(t.id, f.cursor) : undefined
      )
    )
    .orderBy(desc(t.id))
    .limit(limit + 1);
  const entries = rows.slice(0, limit) as AuditRow[];
  return { entries, nextCursor: rows.length > limit ? entries.at(-1)!.id : null };
}
