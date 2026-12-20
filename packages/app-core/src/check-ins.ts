import { and, asc, eq, gte, inArray, isNull, lte, schema, sql, type AnyDb } from "@astro/db";
import type { CardDeck } from "@astro/cards";
import type { Orientation } from "@astro/draw";

export type Outcome = "fit" | "partly" | "not" | "skipped";

export class CheckInError extends Error {
  constructor(readonly code: "not_found" | "too_soon" | "already_done" | "too_long") {
    super(code);
    this.name = "CheckInError";
  }
}

export interface DueCheckIn {
  sessionId: string;
  completedAt: Date;
  spread: "one" | "three";
  /** The card the question is about: the single card, or the Present Major for three pairs. */
  cardId: string;
  orientation: Orientation;
  position: "present" | null;
  /** The deck the reading was shuffled from, for the card's face and meaning (Astro Marseille has its own). */
  deck: CardDeck;
}

const DAY = 86_400_000;
export const NOTE_MAX = 500;

/** Readings 7–30 days old with no check-in yet, oldest first, if the person has check-ins on. */
type DueDeck = { stage: string; order: string[]; orientations: string[]; picks: number[] | null };

/** The query behind `dueCheckIns` (each reading with its first-stage deck, in one round trip), for batching. */
export function dueCheckInsQuery(db: AnyDb, userId: string, now: Date = new Date(), limit = 5) {
  const s = schema.drawSession;
  return db
    .select({
      id: s.id,
      completedAt: s.completedAt,
      spread: s.spread,
      drawDeck: s.deck,
      deck: sql<DueDeck | null>`(select json_build_object('stage', d.stage, 'order', d."order", 'orientations', d.orientations, 'picks', d.picks) from draw_deck d
        where d.session_id = ${s.id} and d.stage = case when ${s.spread} = 'one' then 'single' else 'majors' end)`
    })
    .from(s)
    .innerJoin(schema.user, eq(schema.user.id, s.userId))
    .leftJoin(schema.checkIn, eq(schema.checkIn.sessionId, s.id))
    .where(
      and(
        eq(s.userId, userId),
        eq(s.status, "complete"),
        eq(s.kind, "daily"), // paid questions get no 7-day check-in (plan 4 part 2a, ruling R1)
        inArray(s.spread, ["one", "three"]), // tarot only: oracle readings get none (spec 2026-12-20 §13 call 4)
        eq(schema.user.checkInsEnabled, true),
        isNull(schema.checkIn.sessionId),
        lte(s.completedAt, new Date(now.getTime() - 7 * DAY)),
        gte(s.completedAt, new Date(now.getTime() - 30 * DAY))
      )
    )
    .orderBy(asc(s.completedAt))
    .limit(limit);
}

export function dueCheckInsShape(rows: { id: string; completedAt: Date | null; spread: string; drawDeck?: CardDeck; deck: DueDeck | null }[]): DueCheckIn[] {
  return rows.flatMap((r) => {
    if (r.spread !== "one" && r.spread !== "three") return []; // daily tarot draws only (the query asks for them)
    const deck = r.deck;
    const pos = r.spread === "one" ? deck?.picks?.[0] : deck?.picks?.[1];
    if (!deck || pos === undefined || pos === null || !r.completedAt) return [];
    return [{ sessionId: r.id, completedAt: r.completedAt, spread: r.spread, cardId: deck.order[pos] as string, orientation: deck.orientations[pos] as Orientation, position: r.spread === "three" ? ("present" as const) : null, deck: r.drawDeck ?? "astro" }];
  });
}

/** Readings 7–30 days old with no check-in yet, oldest first (check-ins switched on only). One query. */
export async function dueCheckIns(db: AnyDb, userId: string, now: Date = new Date(), limit = 5): Promise<DueCheckIn[]> {
  return dueCheckInsShape(await dueCheckInsQuery(db, userId, now, limit));
}

/** Records how a reading turned out. Once per reading; never before it is 7 days old. */
export async function saveCheckIn(db: AnyDb, userId: string, sessionId: string, { outcome, note }: { outcome: Outcome; note?: string }, now: Date = new Date()): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new CheckInError("not_found");
  const text = note?.trim() || null;
  if (text && text.length > NOTE_MAX) throw new CheckInError("too_long");
  const [s] = await db
    .select({ completedAt: schema.drawSession.completedAt, status: schema.drawSession.status })
    .from(schema.drawSession)
    .where(and(eq(schema.drawSession.id, sessionId), eq(schema.drawSession.userId, userId)))
    .limit(1);
  if (!s || s.status !== "complete" || !s.completedAt) throw new CheckInError("not_found");
  if (now.getTime() - s.completedAt.getTime() < 7 * DAY) throw new CheckInError("too_soon");
  const inserted = await db.insert(schema.checkIn).values({ sessionId, outcome, note: outcome === "skipped" ? null : text }).onConflictDoNothing().returning({ id: schema.checkIn.sessionId });
  if (!inserted.length) throw new CheckInError("already_done");
}

/** One due check-in for the check-in page, or null if it isn't due for this person. */
export async function findDue(db: AnyDb, userId: string, sessionId: string, now: Date = new Date()): Promise<DueCheckIn | null> {
  return (await dueCheckIns(db, userId, now, 50)).find((d) => d.sessionId === sessionId) ?? null;
}
