import { eq, schema, sql, type AnyDb } from "@astro/db";
import { type NumbersProfile, parseYmd } from "@astro/numbers";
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

/** 12-byte IV, then the AES-GCM ciphertext. */
export async function sealProfile(keyHex: string, userId: string, p: NumbersProfile): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, JSON.stringify(p), aad(userId));
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

/** Throws if the key, the user id or the stored bytes don't match. */
export async function openProfile(keyHex: string, userId: string, sealed: Uint8Array): Promise<NumbersProfile> {
  const bytes = new Uint8Array(sealed);
  return JSON.parse(await decryptKey(keyHex, { iv: bytes.subarray(0, 12), ciphertext: bytes.subarray(12) }, aad(userId))) as NumbersProfile;
}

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

/** "Turn Numbers off": the details go; the dates stay so the change limit still holds. */
export async function clearProfile(db: AnyDb, userId: string): Promise<void> {
  await db.update(p).set({ sealed: null }).where(eq(p.userId, userId));
}
