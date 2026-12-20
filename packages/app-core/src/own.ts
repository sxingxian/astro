import type { DeckId } from "@astro/cards";
import { stripHidden } from "@astro/copy";
import { and, eq, rowsOf, runBatch, schema, sql, type AnyDb } from "@astro/db";

type PaidStatus = (typeof schema.PAID_STATUSES)[number];
import { localDay } from "@astro/draw";
import { getSettings, HttpError } from "@astro/server";
import { getReadingQuery, getReadingShape, type Reading } from "./draw/service";
import { sealedOwnDecks, type OwnDeckCards } from "./draw/own-deck";
import { NOTE_MAX, noteQuery } from "./journal";
import { sealGuidance } from "./draw/guidance";
import { field, typedGuidance, type GuidanceInput } from "./guidance-input";

/** Own-deck draws a person can log in one local day (Plan 5 Part 1), to stop misuse. */
export const OWN_DRAWS_PER_DAY = 20;
const QUESTION_MAX = 280;

export interface OwnDrawView {
  reading: Reading;
  /** A log of the person's own oracle deck (three ways, 20 Dec): its typed cards and their own words, in order. */
  oracleCards?: { cardName: string; message: string | null }[];
  question: string | null;
  note: string | null;
  /** Paid AI readings of this draw past payment, newest first. */
  aiReadings: { id: string; status: PaidStatus; question: string; createdAt: string }[];
}

const UUID = /^[0-9a-f-]{36}$/i;

/** A question as typed, or null for none; refused when too long or carrying hidden or direction characters. */
function cleanQuestion(q: string | undefined): string | null {
  const text = (q ?? "").trim();
  if (!text) return null;
  if (text.length > QUESTION_MAX || stripHidden(text) !== text) throw new HttpError(422, "bad_question");
  return text;
}

/**
 * Saves a draw from the person's own deck, complete, in their own day. The day's count and the insert are one
 * statement; two taps at the very same moment could still make it 21, which is fine for a misuse cap.
 */
export async function logOwnDraw(db: AnyDb, userId: string, tz: string, input: { spread: "one" | "three"; deck?: DeckId; cards: OwnDeckCards; question?: string; note?: string; guidance?: GuidanceInput }, now: Date): Promise<{ id: string }> {
  const deck = input.deck ?? "astro";
  const decks = await sealedOwnDecks(input.spread, input.cards, deck);
  if (!decks) throw new HttpError(422, "bad_cards");
  const question = cleanQuestion(input.question);
  const note = (input.note ?? "").trim() || null;
  if (note && note.length > NOTE_MAX) throw new HttpError(422, "bad_note");
  // The guidance card (spec 2026-12-09 §6.5): a sealed Astro Oracle shuffle drawn on the reading, or the person's own typed card.
  const g = input.guidance;
  if (g?.kind === "astro" && !(await getSettings(db, ["guidance_cards"] as const)).guidance_cards) throw new HttpError(409, "guidance_off");
  const sealed = g?.kind === "astro" ? await sealGuidance(g.role) : null;
  const typed = g?.kind === "own" ? typedGuidance(g) : null;
  const guidanceJson = sealed ? JSON.stringify({ ...sealed, source: "sealed" }) : typed ? JSON.stringify({ role: typed.role, source: "own_deck", deck_name: typed.deckName, card_name: typed.cardName, message: typed.message }) : null;
  const id = crypto.randomUUID();
  const at = now.toISOString();
  const day = localDay(now, tz);
  const done = rowsOf<{ id: string }>(
    await db.execute(sql`
      with n as (
        select count(*)::int as n from draw_session where user_id = ${userId} and kind = 'own' and local_day = ${day}::date
      ), s as (
        insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, source, deck, question, created_at, completed_at)
        select ${id}::uuid, ${userId}, ${input.spread}, ${day}::date, ${tz}, 'complete', 'own', 'own_deck', ${deck}, ${question}, ${at}::timestamptz, ${at}::timestamptz
        from n where n.n < ${OWN_DRAWS_PER_DAY}
        returning id
      ), d as (
        insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks)
        select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint, x.picks
        from s, jsonb_to_recordset(${JSON.stringify(decks)}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text, picks integer[])
      ), t as (
        insert into reading_note (session_id, body) select s.id, ${note} from s where ${note}::text is not null
      ), u as (
        update "user" set log_deck = ${deck}, oracle_deck_name = coalesce(${typed?.deckName ?? null}::text, "user".oracle_deck_name) from s where "user".id = ${userId}
          and ("user".log_deck <> ${deck} or ${typed?.deckName ?? null}::text is not null)
      ), g as (
        insert into guidance_card (session_id, role, source, "order", salt, fingerprint, deck_name, card_name, message)
        select s.id, x.role, x.source, x."order", x.salt, x.fingerprint, x.deck_name, x.card_name, x.message
        from s, jsonb_to_record(${guidanceJson}::text::jsonb) as x(role text, source text, "order" text[], salt text, fingerprint text, deck_name text, card_name text, message text)
        where ${guidanceJson}::text is not null
      )
      select id from s`)
  );
  if (!done.length) throw new HttpError(429, "own_limit");
  return { id };
}

/** A card typed from the person's own oracle deck, as sent. */
export interface OwnOracleCardInput {
  cardName: string;
  message?: string;
}

/**
 * Saves a draw from the person's own oracle deck (spec 2026-12-20 §8): 1–3 typed cards in order, each with optional
 * words, with the deck's name, a question and a note. It counts toward the same daily cap as other own-deck draws,
 * never uses a daily draw and can't be checked. Typed text is stored as text only (422 `bad_cards` otherwise).
 */
export async function logOwnOracle(db: AnyDb, userId: string, tz: string, input: { deckName?: string; cards: OwnOracleCardInput[]; question?: string; note?: string }, now: Date): Promise<{ id: string }> {
  const list = Array.isArray(input.cards) ? input.cards : [];
  if (list.length < 1 || list.length > 3) throw new HttpError(422, "bad_cards");
  const cards = list.map((c, i) => ({ position: i + 1, card_name: field(c?.cardName, 60, true, "bad_cards")!, message: field(c?.message, 280, false, "bad_cards") }));
  const deckName = field(input.deckName, 60, false, "bad_cards");
  const question = cleanQuestion(input.question);
  const note = (input.note ?? "").trim() || null;
  if (note && note.length > NOTE_MAX) throw new HttpError(422, "bad_note");
  const id = crypto.randomUUID();
  const at = now.toISOString();
  const day = localDay(now, tz);
  const done = rowsOf<{ id: string }>(
    await db.execute(sql`
      with n as (
        select count(*)::int as n from draw_session where user_id = ${userId} and kind = 'own' and local_day = ${day}::date
      ), s as (
        insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, source, deck, question, created_at, completed_at)
        select ${id}::uuid, ${userId}, 'oracle_own', ${day}::date, ${tz}, 'complete', 'own', 'own_deck', 'own_oracle', ${question}, ${at}::timestamptz, ${at}::timestamptz
        from n where n.n < ${OWN_DRAWS_PER_DAY}
        returning id
      ), c as (
        insert into own_oracle_card (session_id, position, card_name, message)
        select s.id, x.position, x.card_name, x.message
        from s, jsonb_to_recordset(${JSON.stringify(cards)}::text::jsonb) as x(position smallint, card_name text, message text)
      ), t as (
        insert into reading_note (session_id, body) select s.id, ${note} from s where ${note}::text is not null
      ), u as (
        update "user" set oracle_deck_name = ${deckName} from s where "user".id = ${userId} and ${deckName}::text is not null
      )
      select id from s`)
  );
  if (!done.length) throw new HttpError(429, "own_limit");
  return { id };
}

/** One of the person's own-deck draws with its question, note and AI readings; null if it isn't theirs or isn't one. */
export async function ownDraw(db: AnyDb, userId: string, id: string): Promise<OwnDrawView | null> {
  if (!UUID.test(id)) return null;
  const s = schema.drawSession;
  const pr = schema.paidReading;
  const [rows, note, own, ai, oracle] = await runBatch(db, [
    getReadingQuery(db, { kind: "user", userId, timeZone: "UTC" }, id),
    noteQuery(db, userId, id),
    db.select({ question: s.question }).from(s).where(and(eq(s.id, id), eq(s.userId, userId), eq(s.kind, "own"))),
    db
      .select({ id: pr.id, status: pr.status, question: pr.question, createdAt: pr.createdAt })
      .from(pr)
      .where(and(eq(pr.drawSessionId, id), eq(pr.userId, userId), sql`${pr.status} not in ('awaiting_payment', 'expired')`))
      .orderBy(sql`${pr.createdAt} desc`),
    db
      .select({ cardName: schema.ownOracleCard.cardName, message: schema.ownOracleCard.message })
      .from(schema.ownOracleCard)
      .innerJoin(s, eq(s.id, schema.ownOracleCard.sessionId))
      .where(and(eq(schema.ownOracleCard.sessionId, id), eq(s.userId, userId)))
      .orderBy(schema.ownOracleCard.position)
  ] as const);
  if (!own[0]) return null;
  return {
    reading: getReadingShape(rows),
    ...(oracle.length ? { oracleCards: oracle } : {}),
    question: own[0].question,
    note: note[0]?.body ?? null,
    aiReadings: ai.map((r) => ({ id: r.id, status: r.status as PaidStatus, question: r.question, createdAt: new Date(r.createdAt).toISOString() }))
  };
}

/**
 * Deletes an own-deck draw while nothing is paid for or being made from it (a refunded or abandoned checkout doesn't
 * count; those readings keep their record and lose the link). One statement, so a payment can't slip in between.
 */
export async function deleteOwnDraw(db: AnyDb, userId: string, id: string): Promise<"deleted" | "missing" | "in_use"> {
  if (!UUID.test(id)) return "missing";
  const gone = rowsOf<{ id: string }>(
    await db.execute(sql`
      delete from draw_session d
      where d.id = ${id}::uuid and d.user_id = ${userId} and d.kind = 'own'
        and not exists (select 1 from paid_reading p where p.draw_session_id = d.id and p.status not in ('expired', 'refunded'))
      returning d.id`)
  );
  if (gone.length) return "deleted";
  const [still] = await db.select({ id: schema.drawSession.id }).from(schema.drawSession).where(and(eq(schema.drawSession.id, id), eq(schema.drawSession.userId, userId), eq(schema.drawSession.kind, "own")));
  return still ? "in_use" : "missing";
}
