import { eq, schema, sql, type AnyDb } from "@astro/db";
import { decryptKey, encryptKey } from "@astro/server";
import { CALC_AS, chartProblems, cityById, MAX_CHART_JSON, withReference, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { z } from "zod";

/**
 * Zi Wei Dou Shu birth details and chart (spec 2026-12-09 §7). The browser works the chart out; the server checks
 * its structure, seals it with the birth details under ZIWEI_DATA_KEY and never recalculates or logs either.
 */

/** Changes are free for this long after the first save. */
export const FREE_CHANGE_MS = 24 * 3_600_000;
/** After that, one change per this long (stops people charting their friends). */
export const CHANGE_GAP_MS = 30 * 24 * 3_600_000;

const isRealDay = (s: string) => {
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
};

/** Birth details as sent by the browser: only the shapes in `StoredBirth`, nothing extra. */
export const birthSchema = z.strictObject({
  date: z.discriminatedUnion("calendar", [
    z.strictObject({ calendar: z.literal("solar"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDay) }),
    z.strictObject({ calendar: z.literal("lunar"), year: z.number().int().min(1900).max(2100), month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(30), leap: z.boolean() })
  ]),
  time: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("clock"), minutes: z.number().int().min(0).max(1439) }),
    z.strictObject({ kind: z.literal("period"), hour: z.number().int().min(0).max(12) })
  ]),
  city: z.number().int().positive().refine((id) => cityById(id) !== undefined),
  calcAs: z.enum(CALC_AS)
}) satisfies z.ZodType<StoredBirth>;

export const saveSchema = z.strictObject({ birth: birthSchema, chart: z.unknown() });

export interface Profile {
  birth: StoredBirth;
  chart: ZiweiChart;
}

/** The chart's problems as a short list (empty when it can be stored), plus the checks that tie it to the details. */
export function profileProblems(p: { birth: StoredBirth; chart: unknown }, today: string): string[] {
  if (JSON.stringify(p.chart ?? null).length > MAX_CHART_JSON) return ["chart too large"];
  const problems = chartProblems(p.chart, today);
  if (problems.length) return problems;
  const chart = p.chart as ZiweiChart;
  if (chart.calcAs !== p.birth.calcAs) return ["calcAs"];
  // A solar birth date can't be later than today, and the chart can't be cast more than a day from it (the late 子 hour).
  if (p.birth.date.calendar === "solar") {
    if (p.birth.date.date > today) return ["future birth date"];
    if (Math.abs(Date.parse(chart.solarDate) - Date.parse(p.birth.date.date)) > 86_400_000) return ["chart date"];
  }
  return [];
}

const aad = (userId: string) => `ziwei_profile:${userId}`;

/** 12-byte IV, then the AES-GCM ciphertext. */
export async function sealProfile(keyHex: string, userId: string, p: Profile): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, JSON.stringify(p), aad(userId));
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

/** The details exactly as stored, which may be a chart saved under older rules. Throws if the key, the user id or the bytes don't match. */
export async function openStoredProfile(keyHex: string, userId: string, sealed: Uint8Array): Promise<Profile> {
  const bytes = new Uint8Array(sealed);
  return JSON.parse(await decryptKey(keyHex, { iv: bytes.subarray(0, 12), ciphertext: bytes.subarray(12) }, aad(userId))) as Profile;
}

/**
 * The details with the chart under Astro's current rules (`withReference`: brightness and 辛-year 魁钺, owner 21 Dec
 * 2026), so every reader of a stored chart (the person, exports, paid readings) sees the same chart. No engine needed.
 */
export async function openProfile(keyHex: string, userId: string, sealed: Uint8Array): Promise<Profile> {
  const p = await openStoredProfile(keyHex, userId, sealed);
  return { ...p, chart: withReference(p.chart) };
}

/** When the person may next change their details: null while they may change them now. */
export function nextChangeAt(row: { savedAt: Date; changedAt: Date } | null, now: number): Date | null {
  if (!row || now - row.savedAt.getTime() < FREE_CHANGE_MS) return null;
  const next = row.changedAt.getTime() + CHANGE_GAP_MS;
  return now >= next ? null : new Date(next);
}

const p = schema.ziweiProfile;

/**
 * The first word of the account's name, for the person's own detailed chart. Never sealed with the chart, put in a
 * paid reading, or shown on the Reader Desk.
 */
export async function firstNameOf(db: AnyDb, userId: string): Promise<string | null> {
  const [row] = await db.select({ name: schema.user.name }).from(schema.user).where(eq(schema.user.id, userId));
  const first = Array.from(row?.name.trim().split(/\s+/)[0] ?? "").slice(0, 24).join("");
  return first || null;
}

export async function readProfileRow(db: AnyDb, userId: string) {
  const [row] = await db.select({ sealed: p.sealed, savedAt: p.savedAt, changedAt: p.changedAt }).from(p).where(eq(p.userId, userId));
  return row ?? null;
}

/**
 * Saves or replaces the sealed details, in one statement so two saves at once can't both slip under the limit.
 * Returns the row's dates, or null when the change limit stops it.
 */
export async function writeProfile(db: AnyDb, userId: string, sealed: Uint8Array, engine: string, now: Date): Promise<{ savedAt: Date; changedAt: Date } | null> {
  const rows = await db
    .insert(p)
    .values({ userId, sealed, engine, keyVersion: 1, savedAt: now, changedAt: now, changeCount: 0 })
    .onConflictDoUpdate({
      target: p.userId,
      set: { sealed, engine, keyVersion: 1, changedAt: now, changeCount: sql`${p.changeCount} + 1` },
      setWhere: sql`${p.savedAt} > ${new Date(now.getTime() - FREE_CHANGE_MS).toISOString()}::timestamptz or ${p.changedAt} <= ${new Date(now.getTime() - CHANGE_GAP_MS).toISOString()}::timestamptz`
    })
    .returning({ savedAt: p.savedAt, changedAt: p.changedAt });
  return rows[0] ?? null;
}

/**
 * Stores a chart brought up to the current rules in place of the old one. Not a change of details: the dates and the
 * change count stay, and nothing happens if the chart was deleted meanwhile.
 */
export async function refreshProfile(db: AnyDb, userId: string, sealed: Uint8Array, engine: string): Promise<void> {
  await db.update(p).set({ sealed, engine }).where(sql`${p.userId} = ${userId} and ${p.sealed} is not null`);
}

/** "Delete my chart": the details and chart go; the dates stay so the change limit still holds. */
export async function clearProfile(db: AnyDb, userId: string): Promise<void> {
  await db.update(p).set({ sealed: null, engine: null }).where(eq(p.userId, userId));
}
