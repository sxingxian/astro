import type { DeckId } from "@astro/cards";
import { and, eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { getSettings, HttpError } from "@astro/server";
import { newDecks, pick, type DrawnCard, type Stage } from "../../draw/service";
import { sealedOwnDecks, type OwnDeckCards } from "../../draw/own-deck";
import { DrawError } from "../../draw/errors";
import { activeReader } from "./desk";

export type { OwnDeckCards } from "../../draw/own-deck";

type Held = { userId: string; timeZone: string; spread: "one" | "three"; status: string; drawSessionId: string | null };
// Readers never get the Celtic Cross (AI only, by check), so a reader's spread is one or three.

/** The reading, if this reader holds it. Anyone else gets "not found". */
async function heldBy(db: AnyDb, readerId: string, readingId: string): Promise<Held> {
  await activeReader(db, readerId);
  if (!/^[0-9a-f-]{36}$/i.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const [r] = await db
    // A reader reading always has its person (only partner orders have none, and they are never reader readings).
    .select({ userId: sql<string>`${pr.userId}`, timeZone: pr.timeZone, spread: pr.spread, status: pr.status, drawSessionId: pr.drawSessionId })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.readerId, readerId), eq(pr.kind, "reader"), eq(pr.pickedBy, "reader")));
  if (!r?.spread) throw new HttpError(404, "not_found");
  if (r.status !== "reader_picking") throw new HttpError(409, "cards_set");
  if (r.spread === "celtic") throw new HttpError(404, "not_found");
  return { ...r, spread: r.spread };
}

/** Seals a fresh shuffle for the reading (once: a concurrent first pick reuses it). Returns the draw's id. */
async function sealedSession(db: AnyDb, readerId: string, readingId: string, r: Held, now: Date): Promise<string> {
  if (r.drawSessionId) return r.drawSessionId;
  const { reversal_rate: rate } = await getSettings(db, ["reversal_rate"] as const);
  // Readers' sealed picks stay on the Astro deck, whatever deck the person chose (§8.2).
  const decks = JSON.stringify(await newDecks(r.spread, rate, "astro"));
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
export async function readerPickSealed(db: AnyDb, readerId: string, readingId: string, stage: Stage, positions: number[], now: Date, partial = false): Promise<{ cards: DrawnCard[]; status: "picking" | "complete" }> {
  const r = await heldBy(db, readerId, readingId);
  const sid = await sealedSession(db, readerId, readingId, r, now);
  let out: { cards: DrawnCard[]; status: "picking" | "complete" };
  try {
    out = await pick(db, { kind: "user", userId: r.userId, timeZone: r.timeZone }, sid, stage, positions, now, partial);
  } catch (e) {
    if (e instanceof DrawError && e.code === "stage_done") throw new HttpError(409, "cards_set");
    throw e;
  }
  if (out.status === "complete") await db.update(schema.paidReading).set({ status: "claimed", progressAt: now }).where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "reader_picking")));
  return out;
}

/** The decks an own-deck draw is saved as: each stage holds exactly its picked cards, in reading order. */
/**
 * The reader drew from their own physical deck and says which cards came up. Astro can't verify these, so the draw
 * is labelled `reader_deck`. Saved complete in one statement, only while the reading has no cards yet.
 */
export async function readerRecordOwnDeck(db: AnyDb, readerId: string, readingId: string, cards: OwnDeckCards, now: Date, deck: DeckId = "astro"): Promise<void> {
  const r = await heldBy(db, readerId, readingId);
  if (r.drawSessionId) throw new HttpError(409, "cards_set");
  const sealed = await sealedOwnDecks(r.spread, cards, deck);
  if (!sealed) throw new HttpError(422, "bad_cards");
  const decks = JSON.stringify(sealed);
  const sid = crypto.randomUUID();
  const at = now.toISOString();
  const done = rowsOf(
    await db.execute(sql`
      with r as (
        update paid_reading set draw_session_id = ${sid}::uuid, status = 'claimed', progress_at = ${at}::timestamptz
        where id = ${readingId}::uuid and status = 'reader_picking' and reader_id = ${readerId} and draw_session_id is null
        returning user_id, spread, time_zone, local_day
      ), s as (
        insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, source, deck, created_at, completed_at)
        select ${sid}::uuid, user_id, spread, local_day, time_zone, 'complete', 'paid', 'reader_deck', ${deck}, ${at}::timestamptz, ${at}::timestamptz from r
        returning id
      ), u as (
        update "user" set log_deck = ${deck} where id = ${readerId} and log_deck <> ${deck} and exists (select 1 from s)
      )
      insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks)
      select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint, x.picks
      from s, jsonb_to_recordset(${decks}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text, picks integer[])
      returning session_id`)
  );
  if (!done.length) throw new HttpError(409, "cards_set");
}
