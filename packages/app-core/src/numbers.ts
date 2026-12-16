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

/** "Turn Numbers off": the details, every stored day and the marks go; the dates stay so the change limit still holds. */
export async function clearProfile(db: AnyDb, userId: string): Promise<void> {
  await db.update(p).set({ sealed: null }).where(eq(p.userId, userId));
  await db.delete(nd).where(eq(nd.userId, userId));
  await db.delete(schema.numbersTaste).where(eq(schema.numbersTaste.userId, userId));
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

/* ---------- "Feels right" / "Not for me" (16 Dec) ---------- */

export type PickFormat = "four" | "sets";
/** One mark: the person's local date, which list, the rank (1–5), +1 or −1, and the digits in that pick as a 10-bit mask. */
export type Mark = [date: string, format: PickFormat, rank: number, vote: 1 | -1, mask: number];

export const markSchema = z.strictObject({
  format: z.enum(["four", "sets"]),
  rank: z.number().int().min(1).max(5),
  /** 0 takes the mark away. */
  vote: z.union([z.literal(1), z.literal(-1), z.literal(0)])
});

const tt = schema.numbersTaste;
const tasteAad = (userId: string) => `numbers_taste:${userId}`;

/** Which digits a pick holds (each once): a 4-digit number's digits, or the digits of a set's six main numbers. */
export function pickMask(r: PersonalResult, format: PickFormat, rank: number): number | null {
  const digits = format === "four" ? r.fourDigit[rank - 1]?.value.split("").map(Number) : r.sets[rank - 1]?.main.flatMap((n) => String(n).split("").map(Number));
  return digits ? digits.reduce((m, d) => m | (1 << d), 0) : null;
}

export async function readMarks(db: AnyDb, keyHex: string, userId: string): Promise<Mark[]> {
  const [row] = await db.select({ sealed: tt.sealed }).from(tt).where(eq(tt.userId, userId));
  return row ? (await open<{ marks: Mark[] }>(keyHex, tasteAad(userId), row.sealed)).marks : [];
}

/**
 * Sets (or with vote 0, removes) one mark for `today` and drops marks past the 90 days.
 * shortcut: read-then-write, so two marks sent in the same instant can lose one; a person taps one at a time.
 */
export async function writeMark(db: AnyDb, keyHex: string, userId: string, today: string, format: PickFormat, rank: number, vote: 1 | -1 | 0, mask: number): Promise<Mark[]> {
  const from = minusDays(today, HISTORY_DAYS - 1);
  const marks = (await readMarks(db, keyHex, userId)).filter((m) => m[0] >= from && !(m[0] === today && m[1] === format && m[2] === rank));
  if (vote) marks.push([today, format, rank, vote, mask]);
  if (!marks.length) {
    await db.delete(tt).where(eq(tt.userId, userId));
    return marks;
  }
  const sealed = await seal(keyHex, tasteAad(userId), { marks });
  const now = new Date();
  await db.insert(tt).values({ userId, sealed, updatedAt: now }).onConflictDoUpdate({ target: tt.userId, set: { sealed, updatedAt: now } });
  return marks;
}

/** "Reset my taste", "Turn Numbers off" and changed details (today's marks only). */
export async function clearMarks(db: AnyDb, keyHex: string, userId: string, fromDate?: string): Promise<void> {
  if (!fromDate) return void (await db.delete(tt).where(eq(tt.userId, userId)));
  const marks = (await readMarks(db, keyHex, userId)).filter((m) => m[0] < fromDate);
  if (!marks.length) return void (await db.delete(tt).where(eq(tt.userId, userId)));
  await db.update(tt).set({ sealed: await seal(keyHex, tasteAad(userId), { marks }), updatedAt: new Date() }).where(eq(tt.userId, userId));
}

/** Net marks per digit from the 90 days before `today` (today's own marks start counting tomorrow); undefined if none. */
export function tasteFor(marks: Mark[], today: string): number[] | undefined {
  const from = minusDays(today, HISTORY_DAYS);
  const t = Array<number>(10).fill(0);
  for (const [date, , , vote, mask] of marks) if (date >= from && date < today) for (let d = 0; d < 10; d++) if (mask & (1 << d)) t[d] = (t[d] ?? 0) + vote;
  return t.some(Boolean) ? t : undefined;
}

/** Today's marks as { four: { rank: vote }, sets: { rank: vote } }, for the screens. */
export function marksOn(marks: Mark[], today: string): Record<PickFormat, Record<number, 1 | -1>> {
  const out: Record<PickFormat, Record<number, 1 | -1>> = { four: {}, sets: {} };
  for (const [date, format, rank, vote] of marks) if (date === today) out[format][rank] = vote;
  return out;
}
