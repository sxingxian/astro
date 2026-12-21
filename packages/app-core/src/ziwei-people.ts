import { and, desc, eq, schema, sql, type AnyDb } from "@astro/db";
import { ZIWEI_RELATIONS } from "@astro/db/schema";
import { decryptKey, encryptKey } from "@astro/server";
import { withReference, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { z } from "zod";
import { birthSchema } from "./ziwei";

/**
 * Charts kept for other people (Part 6, owner 21 Dec 2026). Each is saved only with the account holder's tick that
 * they have the person's permission. The birth details and chart are sealed under ZIWEI_DATA_KEY, bound to the owner
 * and the row, like the person's own; the name or nickname is sealed on its own, so it never travels with the chart.
 * Nothing here calculates a chart or logs either. Limits (5 kept, 10 adds in 30 days) are kept by the database.
 */

/** Details and chart can be corrected for this long after adding; after that, delete and add again. */
export const PERSON_EDIT_MS = 24 * 3_600_000;

/** A short name: no control characters (no line breaks or hidden marks). */
const label = z.string().trim().min(1).max(40).refine((s) => ![...s].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127));
export const addPersonSchema = z.strictObject({ label, relation: z.enum(ZIWEI_RELATIONS), consent: z.literal(true), birth: birthSchema, chart: z.unknown() });
export const editPersonSchema = z.strictObject({ label, relation: z.enum(ZIWEI_RELATIONS), birth: birthSchema, chart: z.unknown() });

export type Relation = (typeof ZIWEI_RELATIONS)[number];

export interface KeptChart {
  id: string;
  label: string;
  relation: Relation;
  birth: StoredBirth;
  chart: ZiweiChart;
  createdAt: string;
  /** Until when the details can still be corrected; null once that's passed. */
  editableUntil: string | null;
}

const chartAad = (userId: string, id: string) => `ziwei_person:${userId}:${id}`;
const labelAad = (userId: string, id: string) => `ziwei_person_label:${userId}:${id}`;

async function seal(keyHex: string, aad: string, text: string): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, text, aad);
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

async function open(keyHex: string, aad: string, sealed: Uint8Array): Promise<string> {
  const b = new Uint8Array(sealed);
  return decryptKey(keyHex, { iv: b.subarray(0, 12), ciphertext: b.subarray(12) }, aad);
}

/** The Postgres error code behind a driver or Drizzle error (Drizzle keeps the driver's error in `cause`). */
function pgCode(e: unknown): string | undefined {
  const own = (e as { code?: unknown } | null)?.code;
  const cause = (e as { cause?: { code?: unknown } } | null)?.cause?.code;
  return typeof own === "string" ? own : typeof cause === "string" ? cause : undefined;
}

const t = schema.ziweiPerson;

/** The account holder's kept charts, newest first, with each chart under Astro's current rules. */
export async function listPeople(db: AnyDb, keyHex: string, userId: string, now: Date): Promise<KeptChart[]> {
  const rows = await db.select().from(t).where(eq(t.userId, userId)).orderBy(desc(t.createdAt));
  return Promise.all(
    rows.map(async (r) => {
      const { birth, chart } = JSON.parse(await open(keyHex, chartAad(userId, r.id), r.sealed)) as { birth: StoredBirth; chart: ZiweiChart };
      const until = r.createdAt.getTime() + PERSON_EDIT_MS;
      return {
        id: r.id,
        label: await open(keyHex, labelAad(userId, r.id), r.label),
        relation: r.relation,
        birth,
        chart: withReference(chart),
        createdAt: r.createdAt.toISOString(),
        editableUntil: now.getTime() < until ? new Date(until).toISOString() : null
      };
    })
  );
}

/** Adds a kept chart. "full": already 5 kept; "adds": 10 added in the last 30 days. */
export async function addPerson(
  db: AnyDb,
  keyHex: string,
  userId: string,
  input: { label: string; relation: Relation; birth: StoredBirth; chart: ZiweiChart },
  now: Date
): Promise<{ id: string } | "full" | "adds"> {
  const id = crypto.randomUUID();
  const sealed = await seal(keyHex, chartAad(userId, id), JSON.stringify({ birth: input.birth, chart: input.chart }));
  const sealedLabel = await seal(keyHex, labelAad(userId, id), input.label.trim());
  try {
    await db.insert(t).values({ id, userId, relation: input.relation, label: sealedLabel, sealed, engine: `${input.chart.engine} ${input.chart.rules}`, consentAt: now, createdAt: now, changedAt: now });
  } catch (e) {
    const code = pgCode(e);
    if (code === "ZP001") return "full";
    if (code === "ZP002") return "adds";
    throw e;
  }
  return { id };
}

/** Corrects a kept chart within a day of adding it. "not_found" covers someone else's id; "locked" a passed window. */
export async function editPerson(
  db: AnyDb,
  keyHex: string,
  userId: string,
  id: string,
  input: { label: string; relation: Relation; birth: StoredBirth; chart: ZiweiChart },
  now: Date
): Promise<"ok" | "not_found" | "locked"> {
  const [row] = await db.select({ createdAt: t.createdAt }).from(t).where(and(eq(t.id, id), eq(t.userId, userId)));
  if (!row) return "not_found";
  const sealed = await seal(keyHex, chartAad(userId, id), JSON.stringify({ birth: input.birth, chart: input.chart }));
  const sealedLabel = await seal(keyHex, labelAad(userId, id), input.label.trim());
  // The window is checked again in the update itself, so an edit can't land after it closes.
  const done = await db
    .update(t)
    .set({ relation: input.relation, label: sealedLabel, sealed, engine: `${input.chart.engine} ${input.chart.rules}`, changedAt: now })
    .where(and(eq(t.id, id), eq(t.userId, userId), sql`${t.createdAt} > ${new Date(now.getTime() - PERSON_EDIT_MS).toISOString()}::timestamptz`))
    .returning({ id: t.id });
  return done.length ? "ok" : "locked";
}

/** Deletes a kept chart (the add still counts toward the 30-day limit). */
export async function deletePerson(db: AnyDb, userId: string, id: string): Promise<boolean> {
  const done = await db.delete(t).where(and(eq(t.id, id), eq(t.userId, userId))).returning({ id: t.id });
  return done.length > 0;
}

/**
 * One kept chart and its relationship, for a paid Together reading (Part 7): the chart only, under Astro's current
 * rules. Never the name or the birth details. Null when it isn't this account's.
 */
export async function keptChartOf(db: AnyDb, keyHex: string, userId: string, id: string): Promise<{ chart: ZiweiChart; relation: Relation } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const [r] = await db.select({ sealed: t.sealed, relation: t.relation }).from(t).where(and(eq(t.id, id), eq(t.userId, userId)));
  if (!r) return null;
  const { chart } = JSON.parse(await open(keyHex, chartAad(userId, id), r.sealed)) as { chart: ZiweiChart };
  return { chart: withReference(chart), relation: r.relation };
}
