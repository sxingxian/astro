import { and, asc, desc, eq, gte, isNotNull, lt, schema, sql, type AnyDb } from "@astro/db";
import { localDay } from "@astro/draw";
import { ALGO_VERSION, DEFAULT_DATE_POINTS, DEFAULT_PERSONAL_POINTS, type DateWeights, dateWeights, type NumbersProfile, type PersonalResult, type PersonalWeights, parseYmd, personalWeights, readDatePoints, readPersonalPoints } from "@astro/numbers";
import { decryptKey, encryptKey } from "@astro/server";
import { z } from "zod";

/**
 * Numbers details (spec 2026-12-09-numbers §9): date of birth, "calculate as", the Expression number (worked out on
 * the phone from a name; the name itself is never sent) and Cantonese sounds on/off. Sealed under NUMBERS_DATA_KEY,
 * never logged, never shown to staff.
 */

/** Changes are free for this long after the first save. */
export const FREE_CHANGE_MS = 24 * 3_600_000;
/** After that, one change per this long (stops people working out numbers for others). */
export const CHANGE_GAP_MS = 30 * 24 * 3_600_000;

const EXPRESSION = [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33] as const;

/** What the browser sends: only these fields. `understood` is the "for reflection and entertainment" tick. */
export const saveSchema = z.strictObject({
  birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => parseYmd(s) !== null),
  calculateAs: z.enum(["male", "female"]),
  expression: z.union([z.literal(EXPRESSION), z.null()]),
  sounds: z.boolean(),
  understood: z.literal(true)
});

export type SaveBody = z.infer<typeof saveSchema>;

export const toProfile = (b: SaveBody): NumbersProfile => ({ birth: b.birth, calculateAs: b.calculateAs, expression: b.expression, sounds: b.sounds });

const aad = (userId: string) => `numbers_profile:${userId}`;
const dayAad = (userId: string, date: string) => `number_day:${userId}:${date}`;

/** 12-byte IV, then the AES-GCM ciphertext of the JSON. */
async function seal(keyHex: string, extra: string, value: unknown): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, JSON.stringify(value), extra);
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

/** Throws if the key, the bound data or the stored bytes don't match. */
async function open<T>(keyHex: string, extra: string, sealed: Uint8Array): Promise<T> {
  const bytes = new Uint8Array(sealed);
  return JSON.parse(await decryptKey(keyHex, { iv: bytes.subarray(0, 12), ciphertext: bytes.subarray(12) }, extra)) as T;
}

export const sealProfile = (keyHex: string, userId: string, p: NumbersProfile) => seal(keyHex, aad(userId), p);

/** Throws if the key, the user id or the stored bytes don't match. */
export const openProfile = (keyHex: string, userId: string, sealed: Uint8Array) => open<NumbersProfile>(keyHex, aad(userId), sealed);

/** When the person may next change their details: null while they may change them now. */
export function nextChangeAt(row: { savedAt: Date; changedAt: Date } | null, now: number): Date | null {
  if (!row || now - row.savedAt.getTime() < FREE_CHANGE_MS) return null;
  const next = row.changedAt.getTime() + CHANGE_GAP_MS;
  return now >= next ? null : new Date(next);
}

const p = schema.numbersProfile;

export async function readProfileRow(db: AnyDb, userId: string) {
  const [row] = await db.select({ sealed: p.sealed, savedAt: p.savedAt, changedAt: p.changedAt }).from(p).where(eq(p.userId, userId));
  return row ?? null;
}

/**
 * Saves or replaces the sealed details in one statement, so two saves at once can't both slip under the limit.
 * Returns the row's dates, or null when the change limit stops it. Saving again after turning Numbers off counts
 * as a change.
 */
export async function writeProfile(db: AnyDb, userId: string, sealed: Uint8Array, now: Date): Promise<{ savedAt: Date; changedAt: Date } | null> {
  const rows = await db
    .insert(p)
    .values({ userId, sealed, keyVersion: 1, savedAt: now, changedAt: now, changeCount: 0 })
    .onConflictDoUpdate({
      target: p.userId,
      set: { sealed, keyVersion: 1, changedAt: now, changeCount: sql`${p.changeCount} + 1` },
      setWhere: sql`${p.savedAt} > ${new Date(now.getTime() - FREE_CHANGE_MS).toISOString()}::timestamptz or ${p.changedAt} <= ${new Date(now.getTime() - CHANGE_GAP_MS).toISOString()}::timestamptz`
    })
    .returning({ savedAt: p.savedAt, changedAt: p.changedAt });
  return rows[0] ?? null;
}

/** "Turn Numbers off": the details and every stored day go; the dates stay so the change limit still holds. */
export async function clearProfile(db: AnyDb, userId: string): Promise<void> {
  await db.update(p).set({ sealed: null }).where(eq(p.userId, userId));
  await db.delete(nd).where(eq(nd.userId, userId));
}

/* ---------- Stored days (Part B2): what a pass holder saw, kept 90 days ---------- */

const nd = schema.numberDay;
export const HISTORY_DAYS = 90;

const minusDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** The stored result for one day, if it was opened before with the same algorithm and points version (`tag`). */
export async function readDay(db: AnyDb, keyHex: string, userId: string, date: string, version: string): Promise<PersonalResult | null> {
  const [row] = await db.select({ sealed: nd.sealed, version: nd.algoVersion }).from(nd).where(and(eq(nd.userId, userId), eq(nd.localDate, date)));
  return row && row.version === version ? open<PersonalResult>(keyHex, dayAad(userId, date), row.sealed) : null;
}

/** Keeps the day's result (the first one wins, so two tabs can't disagree) and trims days past the 90. */
export async function saveDay(db: AnyDb, keyHex: string, userId: string, r: PersonalResult, tag: string): Promise<void> {
  const sealed = await seal(keyHex, dayAad(userId, r.date), r);
  await db
    .insert(nd)
    .values({ userId, localDate: r.date, algoVersion: tag, sealed })
    .onConflictDoUpdate({ target: [nd.userId, nd.localDate], set: { algoVersion: tag, sealed }, setWhere: sql`${nd.algoVersion} <> ${tag}` });
  await db.delete(nd).where(and(eq(nd.userId, userId), lt(nd.localDate, minusDays(r.date, HISTORY_DAYS - 1))));
}

/** Changed details: today's stored numbers (and any later) no longer fit, so they go. Past days stay as they were seen. */
export async function clearDaysFrom(db: AnyDb, userId: string, date: string): Promise<void> {
  await db.delete(nd).where(and(eq(nd.userId, userId), gte(nd.localDate, date)));
}

/** The stored days up to `today`, newest first, opened. */
export async function listDays(db: AnyDb, keyHex: string, userId: string, today: string): Promise<PersonalResult[]> {
  const rows = await db
    .select({ date: nd.localDate, sealed: nd.sealed })
    .from(nd)
    .where(and(eq(nd.userId, userId), gte(nd.localDate, minusDays(today, HISTORY_DAYS - 1))))
    .orderBy(asc(nd.localDate));
  const days = await Promise.all(rows.filter((r) => r.date <= today).map((r) => open<PersonalResult>(keyHex, dayAad(userId, r.date), r.sealed)));
  return days.reverse();
}

/* ---------- Points per layer (Part B3) ---------- */

export interface DayWeights {
  /** What a kept day records, e.g. "v1.w3" (w0: the built-in defaults). */
  tag: string;
  personal: PersonalWeights;
  date: DateWeights;
}

const w = schema.numbersWeights;

/**
 * The points a person's `today` uses: the latest version published before that day began in their time zone. So a
 * publish never changes anyone's numbers mid-day; it starts at their next midnight.
 */
export async function weightsFor(db: AnyDb, today: string, tz: string): Promise<DayWeights> {
  // shortcut: reads the 20 newest versions; if more than 20 were published within a day the oldest of them is missed.
  const rows = await db.select().from(w).where(isNotNull(w.publishedAt)).orderBy(desc(w.publishedAt)).limit(20);
  const live = rows.find((r) => localDay(r.publishedAt!, tz) < today);
  if (!live) return { tag: `${ALGO_VERSION}.w0`, personal: personalWeights(DEFAULT_PERSONAL_POINTS), date: dateWeights(DEFAULT_DATE_POINTS) };
  return { tag: `${ALGO_VERSION}.w${live.version}`, personal: personalWeights(readPersonalPoints(live.personal)), date: dateWeights(readDatePoints(live.date)) };
}
