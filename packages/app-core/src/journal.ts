import { getCard, oracleName, type CardDeck } from "@astro/cards";
import { and, desc, eq, inArray, isNotNull, lt, or, schema, sql, type AnyDb } from "@astro/db";
import type { ZiweiJournalItem } from "./ziwei-journal";

export type JournalFilter = "all" | "one" | "three" | "oracle" | "paid" | "own" | "ziwei";

export class JournalError extends Error {
  constructor(readonly code: "not_found" | "too_long") {
    super(code);
    this.name = "JournalError";
  }
}

export interface JournalItem {
  id: string;
  localDay: string;
  /** Oracle spreads (three ways, 20 Dec): an Astro Oracle card of the day or Oracle three, or an own oracle deck's log. */
  spread: "one" | "three" | "season" | "oracle_one" | "oracle_three" | "oracle_own" | "sao" | "mbs" | "paths" | "celtic";
  cardNames: string[];
  /** The drawn cards, for showing their names in the page's language. */
  cards: { id: string; reversed: boolean }[];
  hasNote: boolean;
  /** The note, shortened for the list. */
  note: string | null;
  private: boolean;
  /** A paid question's reading: its status and question. Opens at /ask/{id}. */
  paid?: { id: string; status: string; question: string; kind: "ai" | "reader" };
  /** A draw from the person's own deck: its question and how many AI readings it has. Opens at /own/{id}. */
  own?: { question: string | null; aiCount: number };
  /** A seasonal spread (Plan 5 Part 4b): its season key and how many AI readings it has. Opens at /reading/{id}. */
  season?: { key: string; aiCount: number };
  /** Set when the cards came from a physical Medieval Feathers deck, for the Journal's tag. */
  physicalDeck?: "medieval_feathers";
  /** Set when a sealed draw was shuffled from Astro Marseille, for the Journal's tag. */
  drawDeck?: "astro_marseille";
  /** The reading's guidance card (spec 2026-12-09): an Astro Oracle id once drawn, or the person's own typed card. */
  guidance?: { role: "theme" | "advice" | "both" | null; card: string | null; typed: string | null; then?: string | null };
}

export const NOTE_MAX = 2000;

export type { ZiweiJournalItem } from "./ziwei-journal";
/** A Journal list item: a tarot reading, or a Zi Wei entry or reading (Part C3). */
export type JournalEntry = JournalItem | ZiweiJournalItem;

const encodeCursor = (at: Date, id: string) => Buffer.from(`${at.toISOString()}|${id}`).toString("base64url");
export function decodeCursor(cursor?: string): { at: Date; id: string } | null {
  if (!cursor || cursor.length > 200) return null;
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const at = new Date(iso ?? "");
  return Number.isNaN(at.getTime()) || !id || !/^[0-9a-f-]{36}$/i.test(id) ? null : { at, id };
}

/** A calendar month, "2026-12". */
export const isMonth = (m: string | undefined): m is string => /^(20|21)\d{2}-(0[1-9]|1[0-2])$/.test(m ?? "");
/** The most one month's calendar lists, from each source. */
export const MONTH_LIMIT = 300;

type ListDeck = { order: string[]; orientations: string[]; picks: number[] | null };

/** The finished readings a Journal filter shows. */
function filterWhere(userId: string, filter: Exclude<JournalFilter, "ziwei"> | "none") {
  const s = schema.drawSession;
  return and(
    eq(s.userId, userId),
    eq(s.status, "complete"),
    isNotNull(s.completedAt),
    filter === "all"
      ? undefined
      : filter === "none"
        ? sql`false`
        : filter === "own"
          ? eq(s.kind, "own")
          : filter === "paid"
            ? or(eq(s.kind, "paid"), and(inArray(s.kind, ["own", "season"]), sql`exists (select 1 from paid_reading p where p.draw_session_id = ${s.id} and p.status not in ('awaiting_payment', 'expired'))`))
            : filter === "oracle"
              ? sql`${s.spread} like 'oracle%'`
              : eq(s.spread, filter)
  );
}

/** The months ("2026-12") with something a filter shows, for the calendar's arrows. */
export function journalMonthsQuery(db: AnyDb, userId: string, filter: Exclude<JournalFilter, "ziwei"> | "none") {
  const month = sql<string>`to_char(${schema.drawSession.localDay}, 'YYYY-MM')`;
  return db.selectDistinct({ month }).from(schema.drawSession).where(filterWhere(userId, filter));
}

/** The query behind `listReadings` (each reading with its first-stage deck, in one round trip), for batching. */
export function listReadingsQuery(db: AnyDb, userId: string, { filter = "all", cursor, limit = 20, month }: { filter?: Exclude<JournalFilter, "ziwei"> | "none"; cursor?: string; limit?: number; month?: string }) {
  const s = schema.drawSession;
  const after = decodeCursor(cursor);
  return db
    .select({
      id: s.id,
      localDay: s.localDay,
      spread: s.spread,
      // Read upright (professional reader plan, Part 5): names without ", reversed".
      upright: sql<boolean | null>`(select not u.read_reversed from "user" u where u.id = ${s.userId})`,
      private: s.private,
      completedAt: s.completedAt,
      note: schema.readingNote.body,
      paidId: schema.paidReading.id,
      paidStatus: schema.paidReading.status,
      paidQuestion: schema.paidReading.question,
      paidKind: schema.paidReading.kind,
      kind: s.kind,
      ownQuestion: s.question,
      physicalDeck: s.deck,
      season: s.season,
      aiCount: sql<number | null>`case when ${s.kind} in ('own', 'season') then (select count(*)::int from paid_reading p
        where p.draw_session_id = ${s.id} and p.status not in ('awaiting_payment', 'expired', 'refunded')) end`,
      deck: sql<ListDeck | null>`(select json_build_object('order', d."order", 'orientations', d.orientations, 'picks', d.picks) from draw_deck d
        where d.session_id = ${s.id} and d.stage in ('single', 'majors', 'oracle') limit 1)`,
      // An own oracle deck's typed cards, in drawing order (they have no draw_deck).
      typed: sql<string[] | null>`case when ${s.spread} = 'oracle_own' then (select array_agg(o.card_name order by o.position) from own_oracle_card o where o.session_id = ${s.id}) end`,
      guidance: sql<{ role: "theme" | "advice" | "both" | null; card: string | null; typed: string | null; then?: string | null } | null>`(select json_build_object('role', g.role,
        'card', case when g.pick is not null then g."order"[g.pick + 1] end, 'typed', g.card_name,
        'then', case when g.advice_pick is not null then g."order"[g.advice_pick + 1] end) from guidance_card g where g.session_id = "draw_session"."id")`
    })
    .from(s)
    .leftJoin(schema.readingNote, eq(schema.readingNote.sessionId, s.id))
    // Only a paid question's own draw has one reading; an own-deck draw can have many, counted above instead.
    .leftJoin(schema.paidReading, and(eq(schema.paidReading.drawSessionId, s.id), eq(s.kind, "paid")))
    .where(
      and(
        filterWhere(userId, filter),
        month ? sql`${s.localDay} >= ${`${month}-01`}::date and ${s.localDay} < ${`${month}-01`}::date + interval '1 month'` : undefined,
        after ? or(lt(s.completedAt, after.at), and(eq(s.completedAt, after.at), lt(s.id, after.id))) : undefined
      )
    )
    .orderBy(desc(s.completedAt), desc(s.id))
    .limit(limit + 1);
}

type ListRow = { upright?: boolean | null; guidance?: { role: "theme" | "advice" | "both" | null; card: string | null; typed: string | null; then?: string | null } | null; typed?: string[] | null; id: string; localDay: string; spread: JournalItem["spread"]; season?: string | null; private: boolean; completedAt: Date | null; note: string | null; deck: ListDeck | null; paidId?: string | null; paidStatus?: string | null; paidQuestion?: string | null; paidKind?: "ai" | "reader" | null; kind?: "daily" | "paid" | "own" | "season"; ownQuestion?: string | null; physicalDeck?: CardDeck; aiCount?: number | null };

export function listReadingsShape(rows: ListRow[], limit = 20): { items: JournalItem[]; nextCursor: string | null } {
  const page = rows.slice(0, limit);
  const items = page.map((r): JournalItem => {
    const deck = r.deck;
    // Oracle cards: Astro Oracle's names (always upright), or the person's own typed names (no ids, shown as text).
    const oracle = r.spread.startsWith("oracle");
    const cards = r.spread === "oracle_own" ? [] : (deck?.picks ?? []).map((p) => ({ id: deck!.order[p] as string, reversed: !r.upright && deck!.orientations[p] === "reversed" }));
    const cardNames = r.spread === "oracle_own" ? (r.typed ?? []) : cards.map((c) => (oracle ? oracleName(c.id) : `${getCard(c.id).name}${c.reversed ? ", reversed" : ""}`));
    const note = r.note?.trim() ? r.note.trim() : null;
    const item: JournalItem = { id: r.id, localDay: r.localDay, spread: r.spread, cardNames, cards, hasNote: Boolean(note), note: note && note.length > 80 ? `${note.slice(0, 79)}…` : note, private: r.private, ...(r.physicalDeck === "medieval_feathers" ? { physicalDeck: r.physicalDeck } : r.physicalDeck === "astro_marseille" ? { drawDeck: r.physicalDeck } : {}), ...(r.guidance ? { guidance: r.guidance } : {}) };
    if (r.kind === "season" && r.season) return { ...item, season: { key: r.season, aiCount: Number(r.aiCount ?? 0) } };
    if (r.kind === "own") return { ...item, own: { question: r.ownQuestion ?? null, aiCount: Number(r.aiCount ?? 0) } };
    return r.paidId ? { ...item, paid: { id: r.paidId, status: r.paidStatus ?? "", question: r.paidQuestion ?? "", kind: r.paidKind ?? "ai" } } : item;
  });
  const last = page.at(-1);
  return { items, nextCursor: rows.length > limit && last?.completedAt ? encodeCursor(new Date(last.completedAt), last.id) : null };
}

/**
 * The Journal page with Zi Wei items woven in by time (Part C3). Each source fetched up to `limit + 1` after the same
 * cursor, so the merged page and its next cursor are exact.
 */
export function mergeJournal(drawRows: ListRow[], ziwei: (ZiweiJournalItem & { at: Date })[], limit = 20): { items: JournalEntry[]; nextCursor: string | null } {
  const draws = listReadingsShape(drawRows, drawRows.length).items.map((item, i) => ({ at: drawRows[i]!.completedAt ?? new Date(0), item: item as JournalEntry }));
  const all = [...draws, ...ziwei.map(({ at, ...item }) => ({ at, item: item as JournalEntry }))].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.item.id < b.item.id ? 1 : a.item.id > b.item.id ? -1 : 0));
  const page = all.slice(0, limit);
  const last = page.at(-1);
  return { items: page.map((x) => x.item), nextCursor: all.length > limit && last ? encodeCursor(last.at, last.item.id) : null };
}

/** Completed readings for the journal, newest first, 20 at a time. One query. */
export async function listReadings(db: AnyDb, userId: string, opts: { filter?: Exclude<JournalFilter, "ziwei">; cursor?: string; limit?: number }): Promise<{ items: JournalItem[]; nextCursor: string | null }> {
  return listReadingsShape(await listReadingsQuery(db, userId, opts), opts.limit ?? 20);
}

async function assertOwner(db: AnyDb, userId: string, sessionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new JournalError("not_found");
  const [row] = await db.select({ id: schema.drawSession.id }).from(schema.drawSession).where(and(eq(schema.drawSession.id, sessionId), eq(schema.drawSession.userId, userId))).limit(1);
  if (!row) throw new JournalError("not_found");
}

/** Saves the note on a reading; an empty note removes it. */
export async function setNote(db: AnyDb, userId: string, sessionId: string, body: string): Promise<void> {
  await assertOwner(db, userId, sessionId);
  const text = body.trim();
  if (text.length > NOTE_MAX) throw new JournalError("too_long");
  if (!text) {
    await db.delete(schema.readingNote).where(eq(schema.readingNote.sessionId, sessionId));
    return;
  }
  await db
    .insert(schema.readingNote)
    .values({ sessionId, body: text })
    .onConflictDoUpdate({ target: schema.readingNote.sessionId, set: { body: text, updatedAt: sql`now()` } });
}

/** The note on a reading the person owns (null if none or not theirs), for batching with the reading. */
export function noteQuery(db: AnyDb, userId: string, sessionId: string) {
  return db
    .select({ body: schema.readingNote.body })
    .from(schema.readingNote)
    .innerJoin(schema.drawSession, eq(schema.drawSession.id, schema.readingNote.sessionId))
    .where(and(eq(schema.readingNote.sessionId, sessionId), eq(schema.drawSession.userId, userId)))
    .limit(1);
}

export async function getNote(db: AnyDb, userId: string, sessionId: string): Promise<string | null> {
  await assertOwner(db, userId, sessionId);
  const [row] = await db.select({ body: schema.readingNote.body }).from(schema.readingNote).where(eq(schema.readingNote.sessionId, sessionId)).limit(1);
  return row?.body ?? null;
}

/** Private readings stay in the journal but are left out of Patterns. */
export async function setPrivate(db: AnyDb, userId: string, sessionId: string, value: boolean): Promise<void> {
  await assertOwner(db, userId, sessionId);
  await db.update(schema.drawSession).set({ private: value }).where(eq(schema.drawSession.id, sessionId));
}

/** A reader reading still with its reader (waiting, held, drawing or being checked). */
const WITH_READER = ["offered", "queued", "claimed", "reader_picking", "checking"] as const;

/**
 * Paid readings with no finished draw to list yet, oldest first: shown above the Journal's list. Readings waiting
 * for the person's cards, and reader readings whose reader hasn't drawn yet.
 */
export function waitingPaidQuery(db: AnyDb, userId: string) {
  const p = schema.paidReading;
  return db
    .select({ id: p.id, spread: p.spread, service: p.service, question: p.question, paidAt: p.paidAt, status: p.status, kind: p.kind })
    .from(p)
    .where(
      and(
        eq(p.userId, userId),
        or(
          eq(p.status, "picking"),
          and(eq(p.kind, "reader"), inArray(p.status, [...WITH_READER]), sql`not exists (select 1 from draw_session ds where ds.id = ${p.drawSessionId} and ds.status = 'complete')`)
        )
      )
    )
    .orderBy(p.paidAt)
    .limit(10);
}

/** The oldest paid reading still on its way (cards to pick, being written, or with a reader): shown on Today. */
export function unfinishedPaidQuery(db: AnyDb, userId: string) {
  const p = schema.paidReading;
  return db
    .select({ id: p.id, status: p.status, question: p.question, spread: p.spread, kind: p.kind })
    .from(p)
    // Tarot only: a Zi Wei reading being written shows on the Chart page, not as Today's unfinished tarot reading.
    .where(and(eq(p.userId, userId), eq(p.service, "tarot"), inArray(p.status, ["picking", "writing", ...WITH_READER])))
    .orderBy(p.createdAt)
    .limit(1);
}
