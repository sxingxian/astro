import { and, eq, schema, sql, type AnyDb } from "@astro/db";
import { AUX_STARS, BRANCHES, MAIN_STARS, PALACES } from "@astro/ziwei";
import { z } from "zod";

/**
 * Zi Wei in the Journal (Part C3): saved monthly readings and daily insights (keys only), and paid Zi Wei readings,
 * listed among the tarot readings by time. Patterns doesn't count them.
 */

const STARS = [...MAIN_STARS, ...AUX_STARS] as const;
const landing = z.strictObject({ star: z.enum(STARS), palace: z.enum(PALACES) }).nullable();
export const entryData = z.strictObject({ palace: z.enum(PALACES), branch: z.enum(BRANCHES), help: landing, watch: landing, lunar: z.strictObject({ month: z.number().int().min(1).max(12), leap: z.boolean() }).optional() });
export type EntryData = z.infer<typeof entryData>;

export const saveEntrySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("month"), period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])L?$/), localDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), data: entryData }),
  z.strictObject({ kind: z.literal("day"), period: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), localDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), data: entryData })
]);
export type SaveEntry = z.infer<typeof saveEntrySchema>;

const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/**
 * Saves an entry once per period (a second save of the same month or day changes nothing). A day is today only; a
 * month's first day is within the last 31 days, so entries can't be backdated or made up for other times.
 */
export async function saveEntry(db: AnyDb, userId: string, e: SaveEntry, today: string, now: Date): Promise<"saved" | "already" | "bad_day"> {
  if (e.kind === "day" ? e.localDay !== today || e.period !== today : e.localDay > today || days(e.localDay, today) > 31) return "bad_day";
  const rows = await db.insert(schema.ziweiEntry).values({ userId, kind: e.kind, period: e.period, localDay: e.localDay, data: e.data, createdAt: now }).onConflictDoNothing().returning({ id: schema.ziweiEntry.id });
  return rows.length ? "saved" : "already";
}

export async function getEntry(db: AnyDb, userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const z = schema.ziweiEntry;
  const [r] = await db.select({ id: z.id, kind: z.kind, period: z.period, localDay: z.localDay, data: z.data }).from(z).where(and(eq(z.id, id), eq(z.userId, userId)));
  return r ? { ...r, data: r.data as EntryData } : null;
}

/** A Zi Wei item in the Journal list. Opens at /journal/ziwei/{id}, or /chart/reading/{id} for a paid reading. */
export interface ZiweiJournalItem {
  id: string;
  localDay: string;
  ziwei: { kind: "month" | "day"; palace: string } | { kind: "reading"; scope: "decade" | "year" | "question" | "chart" | "pair"; question: string; status: string };
}

type Row = { id: string; at: Date; local_day: string; kind: string; palace: string | null; scope: string | null; question: string | null; status: string | null };

/** The query behind the Journal's Zi Wei items: saved entries and paid readings, newest first, after the cursor or in one month. */
export function ziweiJournalQuery(db: AnyDb, userId: string, after: { at: Date; id: string } | null, limit: number, month?: string) {
  const cursor = month ? sql`where x.local_day like ${`${month}-%`}` : after ? sql`where (x.at, x.id) < (${after.at.toISOString()}::timestamptz, ${after.id}::uuid)` : sql``;
  return db.execute(sql`
    select * from (
      select e.id, e.created_at as at, e.local_day::text, e.kind, e.data->>'palace' as palace, null as scope, null as question, null as status
        from ziwei_entry e where e.user_id = ${userId}
      union all
      select p.id, p.created_at as at, p.local_day::text, 'reading' as kind, null, p.ziwei_scope, p.question, p.status
        from paid_reading p where p.user_id = ${userId} and p.service = 'ziwei' and p.status not in ('awaiting_payment', 'expired')
    ) x ${cursor}
    order by x.at desc, x.id desc
    limit ${limit + 1}`);
}

/** The months ("2026-12") with a Zi Wei item, for the calendar's arrows. */
export function ziweiMonthsQuery(db: AnyDb, userId: string) {
  return db.execute<{ month: string }>(sql`
    select to_char(e.local_day, 'YYYY-MM') as month from ziwei_entry e where e.user_id = ${userId}
    union
    select to_char(p.local_day, 'YYYY-MM') from paid_reading p where p.user_id = ${userId} and p.service = 'ziwei' and p.status not in ('awaiting_payment', 'expired')`);
}

export function ziweiJournalShape(rows: Row[]): (ZiweiJournalItem & { at: Date })[] {
  return rows.map((r) => ({
    id: r.id,
    at: new Date(r.at),
    localDay: r.local_day,
    ziwei: r.kind === "reading" ? { kind: "reading", scope: r.scope as "decade", question: r.question ?? "", status: r.status ?? "" } : { kind: r.kind as "month", palace: r.palace ?? "" }
  }));
}

/** "Download my data": the saved Zi Wei entries (keys), oldest first. */
export async function entriesForExport(db: AnyDb, userId: string) {
  const z = schema.ziweiEntry;
  const rows = await db.select({ kind: z.kind, period: z.period, localDay: z.localDay, data: z.data }).from(z).where(eq(z.userId, userId)).orderBy(z.createdAt);
  return rows;
}

