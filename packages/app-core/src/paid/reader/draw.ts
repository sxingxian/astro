import { allCards, majors, minors } from "@astro/cards";
import { and, eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { createSalt, fingerprintOf, type Orientation } from "@astro/draw";
import { getSettings, HttpError } from "@astro/server";
import { newDecks, pick, type DrawnCard, type Stage } from "../../draw/service";
import { DrawError } from "../../draw/errors";
import { activeReader } from "./desk";

/** Cards a reader drew from their own physical deck, in reading order. Three pairs: Major, its Minor clarifier, ×3. */
export interface OwnDeckCards {
  positions: { card: string; reversed: boolean }[];
}

const MAJORS = new Set(majors.map((c) => c.id));
const MINORS = new Set(minors.map((c) => c.id));
const ALL = new Set(allCards.map((c) => c.id));

type Held = { userId: string; timeZone: string; spread: "one" | "three"; status: string; drawSessionId: string | null };

/** The reading, if this reader holds it. Anyone else gets "not found". */
async function heldBy(db: AnyDb, readerId: string, readingId: string): Promise<Held> {
  await activeReader(db, readerId);
  if (!/^[0-9a-f-]{36}$/i.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const [r] = await db
    .select({ userId: pr.userId, timeZone: pr.timeZone, spread: pr.spread, status: pr.status, drawSessionId: pr.drawSessionId })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.readerId, readerId), eq(pr.kind, "reader"), eq(pr.pickedBy, "reader")));
  if (!r) throw new HttpError(404, "not_found");
  if (r.status !== "reader_picking") throw new HttpError(409, "cards_set");
  return r;
}

/** Seals a fresh shuffle for the reading (once: a concurrent first pick reuses it). Returns the draw's id. */
async function sealedSession(db: AnyDb, readerId: string, readingId: string, r: Held, now: Date): Promise<string> {
  if (r.drawSessionId) return r.drawSessionId;
  const { reversal_rate: rate } = await getSettings(db, ["reversal_rate"] as const);
  const decks = JSON.stringify(await newDecks(r.spread, rate));
  const sid = crypto.randomUUID();
  await db.execute(sql`
    with r as (
      update paid_reading set draw_session_id = ${sid}::uuid, progress_at = ${now.toISOString()}::timestamptz
      where id = ${readingId}::uuid and status = 'reader_picking' and reader_id = ${readerId} and draw_session_id is null
      returning user_id, spread, time_zone, local_day
    ), s as (
      insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, source, created_at)
      select ${sid}::uuid, user_id, spread, local_day, time_zone, 'picking', 'paid', 'sealed', ${now.toISOString()}::timestamptz from r
      returning id
    )
    insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
    select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
    from s, jsonb_to_recordset(${decks}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text)`);
  const [again] = await db.select({ sid: schema.paidReading.drawSessionId }).from(schema.paidReading).where(eq(schema.paidReading.id, readingId));
  if (!again?.sid) throw new HttpError(409, "cards_set");
  return again.sid;
}

/**
 * The reader picks positions from Astro's sealed deck for the person (same rules as the person's own pick). The
 * draw belongs to the person; when its last stage is picked the reading moves on to `claimed`.
 */
export async function readerPickSealed(db: AnyDb, readerId: string, readingId: string, stage: Stage, positions: number[], now: Date): Promise<{ cards: DrawnCard[]; status: "picking" | "complete" }> {
  const r = await heldBy(db, readerId, readingId);
  const sid = await sealedSession(db, readerId, readingId, r, now);
  let out: { cards: DrawnCard[]; status: "picking" | "complete" };
  try {
    out = await pick(db, { kind: "user", userId: r.userId, timeZone: r.timeZone }, sid, stage, positions, now);
  } catch (e) {
    if (e instanceof DrawError && e.code === "stage_done") throw new HttpError(409, "cards_set");
    throw e;
  }
  if (out.status === "complete") await db.update(schema.paidReading).set({ status: "claimed", progressAt: now }).where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "reader_picking")));
  return out;
}

/** The decks an own-deck draw is saved as: each stage holds exactly its picked cards, in reading order. */
function ownDecks(spread: "one" | "three", cards: OwnDeckCards): { stage: Stage; order: string[]; orientations: Orientation[] }[] | null {
  const list = Array.isArray(cards?.positions) ? cards.positions : [];
  const ids = list.map((p) => (p && typeof p.card === "string" ? p.card : ""));
  if (list.some((p) => typeof p?.reversed !== "boolean") || new Set(ids).size !== ids.length || !ids.every((id) => ALL.has(id))) return null;
  const turn = (i: number): Orientation => (list[i]!.reversed ? "reversed" : "upright");
  if (spread === "one") return list.length === 1 ? [{ stage: "single", order: ids, orientations: [turn(0)] }] : null;
  if (list.length !== 6) return null;
  const major = [0, 2, 4];
  const minor = [1, 3, 5];
  if (!major.every((i) => MAJORS.has(ids[i]!)) || !minor.every((i) => MINORS.has(ids[i]!))) return null;
  return [
    { stage: "majors", order: major.map((i) => ids[i]!), orientations: major.map(turn) },
    { stage: "minors", order: minor.map((i) => ids[i]!), orientations: minor.map(turn) }
  ];
}

/**
 * The reader drew from their own physical deck and says which cards came up. Astro can't verify these, so the draw
 * is labelled `reader_deck`. Saved complete in one statement, only while the reading has no cards yet.
 */
export async function readerRecordOwnDeck(db: AnyDb, readerId: string, readingId: string, cards: OwnDeckCards, now: Date): Promise<void> {
  const r = await heldBy(db, readerId, readingId);
  if (r.drawSessionId) throw new HttpError(409, "cards_set");
  const plan = ownDecks(r.spread, cards);
  if (!plan) throw new HttpError(422, "bad_cards");
  const decks = JSON.stringify(
    await Promise.all(
      plan.map(async (d) => {
        const salt = createSalt();
        return { ...d, salt, fingerprint: await fingerprintOf(d.order, d.orientations, salt), picks: d.order.map((_, i) => i) };
      })
    )
  );
  const sid = crypto.randomUUID();
  const at = now.toISOString();
  const done = rowsOf(
    await db.execute(sql`
      with r as (
        update paid_reading set draw_session_id = ${sid}::uuid, status = 'claimed', progress_at = ${at}::timestamptz
        where id = ${readingId}::uuid and status = 'reader_picking' and reader_id = ${readerId} and draw_session_id is null
        returning user_id, spread, time_zone, local_day
      ), s as (
        insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, source, created_at, completed_at)
        select ${sid}::uuid, user_id, spread, local_day, time_zone, 'complete', 'paid', 'reader_deck', ${at}::timestamptz, ${at}::timestamptz from r
        returning id
      )
      insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks)
      select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint, x.picks
      from s, jsonb_to_recordset(${decks}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text, picks integer[])
      returning session_id`)
  );
  if (!done.length) throw new HttpError(409, "cards_set");
}
