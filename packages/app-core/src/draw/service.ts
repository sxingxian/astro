import { drawPools, isDrawDeck, ORACLE_IDS, type CardDeck, type DrawDeckId } from "@astro/cards";
import { and, desc, eq, getTableColumns, rowsOf, runInOrder, schema, sql, type AnyDb } from "@astro/db";
import { SEASON_POSITIONS, SPREAD_POSITIONS, createDeck, isExtraSpread, isTimeZone, localDay, nextLocalMidnight, seasonOf, type ExtraSpread, type Orientation } from "@astro/draw";
import { getSettings } from "@astro/server";
import { drawChoiceFor } from "../deck-choice";
import { DrawError } from "./errors";
import { guidanceJsonSql, guidanceView, pickGuidanceCard, sealGuidance, type GuidanceJson, type GuidanceView } from "./guidance";

export type Actor =
  | { kind: "user"; userId: string; timeZone: string }
  | { kind: "guest"; guestHash: string; ipHash: string; timeZone: string }
  /** A person reading through a partner's Telegram bot: `<partner>:<uuid>` (migration 0028). */
  | { kind: "partner"; subject: string; timeZone: string };
export type TarotSpread = "one" | "three";
/** Oracle readings on their own (three ways, 20 Dec): a card of the day and Oracle three, from Astro Oracle's 52. */
export type OracleSpread = "oracle_one" | "oracle_three";
/** Professional spreads (professional reader plan, Part 5): free daily spreads for members, from the whole deck. */
export type Spread = TarotSpread | OracleSpread | ExtraSpread;
/**
 * A reading's spread: a daily or paid spread, a seasonal spread (Plan 5 Part 4b), whose cards come from one whole
 * deck, or a log of the person's own oracle deck (`oracle_own`, typed cards, no shuffle).
 */
export type ReadingSpread = Spread | "season" | "oracle_own" | "celtic";
/** A spread a deck can be shuffled for: the free ones, and the Celtic Cross of a paid AI reading (Part 5). */
export type ShuffleSpread = Spread | "celtic";
export type Stage = "single" | "majors" | "minors" | "oracle";
export const isOracleSpread = (spread: string): spread is OracleSpread => spread === "oracle_one" || spread === "oracle_three";
/** Oracle three's positions, in drawing order. */
export const ORACLE_POSITIONS = ["keep", "release", "embrace"] as const;

export interface DrawnCard {
  position: number;
  cardId: string;
  orientation: Orientation;
}

export interface DeckView {
  stage: Stage;
  size: number;
  fingerprint: string;
  picks: number[];
  cards: DrawnCard[];
}

export interface StartResult {
  sessionId: string;
  spread: ReadingSpread;
  /** The season key (`lny-2027`) of a seasonal spread; null otherwise. */
  season: string | null;
  status: "picking" | "complete" | "deleted";
  timeZone: string;
  /** The deck the cards came from: Astro's own ("astro", "astro_marseille") for sealed draws, a physical one for logs. Set when the draw starts, so the draw screen knows it while the cards are face down. */
  deck: CardDeck;
  decks: DeckView[];
  /** The reading's guidance card (spec 2026-12-09), or null when it has none. */
  guidance: GuidanceView | null;
  /** The area a signed-in person chose to read for (professional reader plan, Part 3), or null. */
  focus: Focus | null;
}

/** The areas a signed-in person can read a free draw for. Only the area is kept, never their words. */
export const FOCUSES = ["self", "love", "work", "growth"] as const;
export type Focus = (typeof FOCUSES)[number];

export interface Reading extends StartResult {
  localDay: string;
  private: boolean;
  /** "own" for a draw logged from the person's own deck: no shuffle to verify. */
  kind: "daily" | "paid" | "own" | "season";
  createdAt: string;
  completedAt: string | null;
  /** Present only once the reading is complete. */
  reveal?: { stage: Stage; order: string[]; orientations: Orientation[]; salt: string }[];
}

const GUEST_TTL_MS = 48 * 3600_000;

type SessionRow = typeof schema.drawSession.$inferSelect;
type Plan = { stage: Stage; cards: readonly string[]; count: number }[];

/**
 * Each draw deck's stages, built once: one card from the whole deck (78 or 80); Three pairs from its trumps (22, or 24
 * with La Foundre and Le Consultant) then its 56 Minors.
 */
function plansOf(deck: DrawDeckId): Record<TarotSpread | ExtraSpread | "celtic", Plan> {
  const pool = drawPools(deck);
  return {
    one: [{ stage: "single", cards: pool.all, count: 1 }],
    three: [
      { stage: "majors", cards: pool.trumps, count: 3 },
      { stage: "minors", cards: pool.minors, count: 3 }
    ],
    // Professional spreads: one card per position from the whole deck.
    sao: [{ stage: "single", cards: pool.all, count: SPREAD_POSITIONS.sao.length }],
    mbs: [{ stage: "single", cards: pool.all, count: SPREAD_POSITIONS.mbs.length }],
    paths: [{ stage: "single", cards: pool.all, count: SPREAD_POSITIONS.paths.length }],
    celtic: [{ stage: "single", cards: pool.all, count: SPREAD_POSITIONS.celtic.length }]
  };
}
const STAGES: Record<DrawDeckId, Record<TarotSpread | ExtraSpread | "celtic", Plan>> = { astro: plansOf("astro"), astro_marseille: plansOf("astro_marseille") };
/** Oracle readings: one stage of all 52 Astro Oracle cards, one or three picked in order. */
const ORACLE_PLANS: Record<OracleSpread, Plan> = {
  oracle_one: [{ stage: "oracle", cards: ORACLE_IDS, count: 1 }],
  oracle_three: [{ stage: "oracle", cards: ORACLE_IDS, count: 3 }]
};

/** The stages a spread is shuffled and picked in: a tarot spread from this deck's cards, an oracle one from Astro Oracle. */
export const stagesFor = (spread: ShuffleSpread, deck: DrawDeckId): Plan => (isOracleSpread(spread) ? ORACLE_PLANS[spread] : STAGES[deck][spread]);

/**
 * How a reading's cards are picked: by its spread and its own deck (set when it started, never changed), and for a
 * seasonal spread, one pick per position. A logged draw (a physical deck) is already complete; its plan only names
 * its stages.
 */
function planOf(s: { spread: ReadingSpread; season: string | null; deck: CardDeck }): Plan | null {
  const deck: DrawDeckId = isDrawDeck(s.deck) ? s.deck : "astro";
  if (s.spread === "oracle_own") return null; // typed cards: nothing to pick
  if (s.spread !== "season") return stagesFor(s.spread, deck);
  const kind = s.season ? seasonOf(s.season) : null;
  return kind ? [{ stage: "single", cards: stagesFor("one", deck)[0]!.cards, count: SEASON_POSITIONS[kind].length }] : null;
}
type DeckRow = typeof schema.drawDeck.$inferSelect;

const zoneOf = (actor: Actor) => (isTimeZone(actor.timeZone) ? actor.timeZone : "UTC");

const ownerFilter = (actor: Actor) =>
  actor.kind === "user"
    ? eq(schema.drawSession.userId, actor.userId)
    : actor.kind === "partner"
      ? eq(schema.drawSession.partnerSubject, actor.subject)
      : eq(schema.drawSession.guestHash, actor.guestHash);

/** `upright`: the person reads every card upright (their setting), so a reversed card is shown to them upright. */
function deckView(d: DeckRow, upright = false): DeckView {
  const picks = d.picks ?? [];
  return {
    stage: d.stage,
    size: d.order.length,
    fingerprint: d.fingerprint,
    picks,
    cards: picks.map((p) => ({ position: p, cardId: d.order[p] as string, orientation: upright ? "upright" : (d.orientations[p] as Orientation) }))
  };
}

const stageRank = (s: Stage) => ({ single: 0, majors: 0, minors: 1, oracle: 0 })[s];

async function decksFor(db: Pick<AnyDb, "select">, sessionId: string): Promise<DeckRow[]> {
  const rows = await db.select().from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, sessionId));
  return rows.sort((a, b) => stageRank(a.stage) - stageRank(b.stage));
}

/** The session's decks inside the same query (one round trip), as JSON rows. */
type DeckJson = { session_id: string; stage: Stage; order: string[]; orientations: string[]; salt: string; fingerprint: string; picks: number[] | null };
const decksJson = sql<DeckJson[]>`coalesce((select json_agg(d) from draw_deck d where d.session_id = ${schema.drawSession.id}), '[]'::json)`;
const toDecks = (rows: DeckJson[]): DeckRow[] =>
  rows
    .map((d) => ({ sessionId: d.session_id, stage: d.stage, order: d.order, orientations: d.orientations, salt: d.salt, fingerprint: d.fingerprint, picks: d.picks ?? [] }))
    .sort((a, b) => stageRank(a.stage) - stageRank(b.stage));
/** A draw_session row with its decks and guidance card, for `getReadingShape` (also used by the data download). */
/** True when the reading's owner reads every card upright (professional reader plan, Part 5); null for guests and partners. */
const uprightJson = sql<boolean | null>`(select not u.read_reversed from "user" u where u.id = ${schema.drawSession.userId})`;
export const withDecks = { ...getTableColumns(schema.drawSession), decks: decksJson, guidance: guidanceJsonSql, upright: uprightJson };

function startResult(s: SessionRow, decks: DeckRow[], guidance: GuidanceJson | null = null, upright?: boolean | null): StartResult {
  return { sessionId: s.id, spread: s.spread, season: s.season, status: s.status, timeZone: s.timeZone, deck: s.deck, decks: decks.map((d) => deckView(d, upright === true)), guidance: guidanceView(guidance), focus: s.focus ?? null };
}

/** A spread's freshly shuffled, sealed decks (one per stage) from this deck's cards, ready to save. */
export async function newDecks(spread: ShuffleSpread, reversalRate: number, deck: DrawDeckId): Promise<({ stage: Stage } & Awaited<ReturnType<typeof createDeck>>)[]> {
  return Promise.all(stagesFor(spread, deck).map(async (s) => ({ stage: s.stage, ...(await createDeck(s.cards, reversalRate)) })));
}

/** The query behind `findToday` (the latest reading for this spread, with its decks), for batching. */
export function findTodayQuery(db: AnyDb, actor: Actor, spread: Spread) {
  // Guests have one daily reading, a tarot card; their query ignores the spread, so an oracle one never matches it.
  const daily = eq(schema.drawSession.kind, "daily");
  const where = actor.kind === "guest" ? and(ownerFilter(actor), daily) : and(ownerFilter(actor), eq(schema.drawSession.spread, spread), daily);
  return db.select(withDecks).from(schema.drawSession).where(where).orderBy(desc(schema.drawSession.createdAt)).limit(1);
}

/** Today's reading from `findTodayQuery`'s rows: the latest one, if it still counts as today in its own timezone. */
export function findTodayShape(rows: (SessionRow & { decks: DeckJson[]; guidance?: GuidanceJson | null; upright?: boolean | null })[], now: Date = new Date()): StartResult | null {
  const latest = rows[0];
  if (!latest || localDay(now, latest.timeZone) !== latest.localDay) return null;
  return startResult(latest, toDecks(latest.decks), latest.guidance ?? null, latest.upright);
}

/** Today's reading for this spread if one exists, without creating anything. One query. */
export async function findToday(db: AnyDb, actor: Actor, spread: Spread, now: Date = new Date()): Promise<StartResult | null> {
  return findTodayShape(await findTodayQuery(db, actor, spread), now);
}

/**
 * Starts today's reading, or returns the one already in progress. A completed reading for today
 * raises `daily_limit` with the time the person can draw again.
 *
 * The check and the insert run under a per-person advisory lock, so parallel requests (two tabs, or
 * a guest sending several timezones at once) can never create two readings for one day.
 */
/** The Postgres error code behind a driver or Drizzle error (Drizzle keeps the driver's error in `cause`). */
function pgCode(e: unknown): string | undefined {
  const own = (e as { code?: unknown } | null)?.code;
  const cause = (e as { cause?: { code?: unknown } } | null)?.cause?.code;
  return typeof own === "string" ? own : typeof cause === "string" ? cause : undefined;
}

/** A draw_session row as `to_jsonb` returns it. */
type SessionJson = { id: string; user_id: string | null; guest_hash: string | null; partner_subject?: string | null; spread: Spread; local_day: string; time_zone: string; status: "picking" | "complete" | "deleted"; private: boolean; kind?: "daily" | "paid" | "own" | "season"; season?: string | null; source?: "sealed" | "reader_deck" | "own_deck"; deck?: CardDeck; question?: string | null; focus?: Focus | null; created_at: string; completed_at: string | null; deleted_at?: string | null };
const sessionOf = (j: SessionJson): SessionRow => ({
  id: j.id,
  userId: j.user_id,
  guestHash: j.guest_hash,
  partnerSubject: j.partner_subject ?? null,
  spread: j.spread,
  localDay: j.local_day,
  timeZone: j.time_zone,
  status: j.status,
  private: j.private,
  kind: j.kind ?? "daily",
  season: j.season ?? null,
  source: j.source ?? "sealed",
  deck: j.deck ?? "astro",
  question: j.question ?? null,
  focus: j.focus ?? null,
  createdAt: new Date(j.created_at),
  completedAt: j.completed_at ? new Date(j.completed_at) : null,
  deletedAt: j.deleted_at ? new Date(j.deleted_at) : null
});

/**
 * Starts today's reading, or returns it if it exists (`daily_limit` once it's complete). One database call (the
 * `start_draw` function, migration 0008: lock, today's reading, guest cap, inserts), so it works over Neon's HTTPS
 * driver, after reading the settings and the person's deck side by side. A new reading is shuffled from that deck
 * (migration 0023 stores it); a reading already started for today comes back on its own deck, so changing deck never
 * gives another draw.
 */
export async function startDraw(db: AnyDb, actor: Actor, spread: Spread, now: Date = new Date()): Promise<StartResult> {
  const oracle = isOracleSpread(spread);
  // Oracle readings are for members only (spec 2026-12-20 §3); partners draw tarot through startPartnerDraw.
  if (actor.kind === "partner") {
    if (oracle || isExtraSpread(spread)) throw new DrawError("guest_spread");
    return startPartnerDraw(db, actor, spread as TarotSpread, "astro", now);
  }
  if (actor.kind === "guest" && spread !== "one") throw new DrawError("guest_spread");

  const timeZone = zoneOf(actor);
  const day = localDay(now, timeZone);
  const [{ reversal_rate: rate, guest_daily_cap: cap, oracle_readings: oracleOn }, choice] = await Promise.all([
    getSettings(db, ["reversal_rate", "guest_daily_cap", "oracle_readings"] as const),
    drawChoiceFor(db, actor.kind === "user" ? actor.userId : null)
  ]);
  // A new oracle reading needs the switch on; one already started today is returned below whatever it is now.
  const drawDeck = oracle ? "astro_oracle" : choice.deck;
  // The guidance card is sealed alongside (never for guests, never on an oracle reading); a reading already started
  // keeps whatever it has. Oracle cards are always upright.
  const [decks, guidance] = await Promise.all([
    Promise.all(stagesFor(spread, choice.deck).map(async (s) => ({ stage: s.stage, deck: await createDeck(s.cards, oracle ? 0 : rate) }))),
    actor.kind === "user" && choice.guidance && !oracle && !isExtraSpread(spread) ? sealGuidance(choice.guidance) : Promise.resolve(null)
  ]);
  const finish = (session: SessionRow, rows: DeckRow[], g: GuidanceJson | null): StartResult => {
    // A deleted reading keeps the day used, and there's no reading left to send the person to.
    if (session.status === "deleted") throw new DrawError("daily_limit", { deleted: true, resetsAt: nextLocalMidnight(now, session.timeZone).toISOString() });
    if (session.status === "complete") throw new DrawError("daily_limit", { sessionId: session.id, resetsAt: nextLocalMidnight(now, session.timeZone).toISOString() });
    return startResult(session, rows, g);
  };

  // Switched off: today's oracle reading, if already started, still opens; no new one starts.
  if (oracle && !oracleOn) {
    const today = await findToday(db, actor, spread, now);
    if (!today) throw new DrawError("oracle_off");
    const [row] = await getReadingQuery(db, actor, today.sessionId);
    if (!row) throw new DrawError("oracle_off");
    return finish(row, toDecks(row.decks), null);
  }

  try {
    const user = actor.kind === "user" ? actor.userId : null;
    const guest = actor.kind === "guest" ? actor.guestHash : null;
    const ip = actor.kind === "guest" ? actor.ipHash : null;
    const cutoff = new Date(now.getTime() - GUEST_TTL_MS).toISOString();
    const deckJson = JSON.stringify(decks.map(({ stage, deck }) => ({ stage, ...deck })));
    const [row] = rowsOf<{ r: unknown }>(
      await db.execute(
        sql`select start_draw(${user}, ${guest}, ${ip}, ${spread}, ${day}::date, ${timeZone}, ${now.toISOString()}::timestamptz, ${now.toISOString().slice(0, 10)}::date, ${cutoff}::timestamptz, ${cap}::int, ${deckJson}::text::jsonb, ${drawDeck}::text, ${guidance ? JSON.stringify(guidance) : null}::text::jsonb) as r`
      )
    );
    const r = (typeof row?.r === "string" ? JSON.parse(row.r) : row?.r) as { session: SessionJson; decks: DeckJson[]; guidance?: GuidanceJson | null };
    const started = finish(sessionOf(r.session), toDecks(r.decks), r.guidance ?? null);
    // Coming back to a half-picked draw: read it as the person sees it, with their upright setting.
    return actor.kind === "user" && started.decks.some((d) => d.cards.length) ? await getReading(db, actor, started.sessionId) : started;
  } catch (e) {
    if (e instanceof DrawError) throw e;
    const code = pgCode(e);
    if (code === "AS429") throw new DrawError("rate_limited");
    if (code === "AS404") throw new DrawError("not_found");
    throw e;
  }
}

/** How long a partner person's free readings are kept (they have no Journal at Astro). */
export const PARTNER_TTL_MS = 30 * 24 * 3600_000;

/**
 * Starts today's reading of this spread for a partner person, or returns it (`daily_limit` once it's complete): the
 * member rules without an account. The partner picks the deck for its bot; the shuffle is Astro's as for everyone.
 * One database call (`start_partner_draw`, migration 0028).
 */
export async function startPartnerDraw(db: AnyDb, actor: Extract<Actor, { kind: "partner" }>, spread: TarotSpread, deck: DrawDeckId, now: Date = new Date()): Promise<StartResult> {
  const timeZone = zoneOf(actor);
  const day = localDay(now, timeZone);
  const { reversal_rate: rate } = await getSettings(db, ["reversal_rate"] as const);
  const decks = await Promise.all(stagesFor(spread, deck).map(async (s) => ({ stage: s.stage, ...(await createDeck(s.cards, rate)) })));
  const cutoff = new Date(now.getTime() - PARTNER_TTL_MS).toISOString();
  try {
    const [row] = rowsOf<{ r: unknown }>(
      await db.execute(
        sql`select start_partner_draw(${actor.subject}, ${spread}, ${day}::date, ${timeZone}, ${now.toISOString()}::timestamptz, ${cutoff}::timestamptz, ${JSON.stringify(decks)}::text::jsonb, ${deck}::text) as r`
      )
    );
    const r = (typeof row?.r === "string" ? JSON.parse(row.r) : row?.r) as { session: SessionJson; decks: DeckJson[] };
    const session = sessionOf(r.session);
    if (session.status !== "picking") throw new DrawError("daily_limit", { sessionId: session.id, resetsAt: nextLocalMidnight(now, session.timeZone).toISOString() });
    return startResult(session, toDecks(r.decks));
  } catch (e) {
    if (e instanceof DrawError) throw e;
    if (pgCode(e) === "AS404") throw new DrawError("not_found");
    throw e;
  }
}

/** Deletes every reading of a partner person (the partner's "forget me"). Returns how many were deleted. */
export async function forgetPartnerPerson(db: AnyDb, subject: string): Promise<number> {
  // A paid reading still being picked or written keeps its cards until it's done (they're what's being read).
  const busy = sql`exists (select 1 from paid_reading p where p.draw_session_id = ${schema.drawSession.id} and p.status in ('picking', 'writing'))`;
  const rows = await db.delete(schema.drawSession).where(and(eq(schema.drawSession.partnerSubject, subject), sql`not ${busy}`)).returning({ id: schema.drawSession.id });
  return rows.length;
}

/** True when `list` begins with `start`, in order. */
const beginsWith = (list: number[], start: number[]) => start.length <= list.length && start.every((v, i) => v === list[i]);
const pgInts = (list: number[]) => `{${list.join(",")}}`;

/**
 * Reveals the cards at the chosen positions, once they are saved. A stage is sent whole, or with `partial` a card at a
 * time: each request repeats the places already picked and adds to them. Saved places never change, so a card that has
 * been seen can't be swapped, and nothing but the saved cards is ever returned. Repeating a pick returns the same cards.
 * Two database requests.
 */
export async function pick(db: AnyDb, actor: Actor, sessionId: string, stage: Stage, positions: number[], now: Date = new Date(), partial = false): Promise<{ cards: DrawnCard[]; status: "picking" | "complete" }> {
  // The reading and its decks in one query.
  const [session] = await getReadingQuery(db, actor, sessionId);
  if (!session || session.status === "deleted") throw new DrawError("not_found");
  const plan = planOf(session);
  if (!plan) throw new DrawError("not_found");
  // A Theme guidance card (alone or the first of Both) is drawn first: the tarot waits for it.
  if ((session.guidance?.role === "theme" || session.guidance?.role === "both") && session.guidance.source === "sealed" && session.guidance.pick === null) throw new DrawError("wrong_stage");
  const stageIndex = plan.findIndex((p) => p.stage === stage);
  if (stageIndex < 0) throw new DrawError("wrong_stage");
  const spec = plan[stageIndex]!;

  const decks = toDecks(session.decks);
  const deck = decks.find((d) => d.stage === stage);
  if (!deck) throw new DrawError("not_found");
  const previous = stageIndex > 0 ? decks.find((d) => d.stage === plan[stageIndex - 1]!.stage) : undefined;
  if (previous && (previous.picks ?? []).length < plan[stageIndex - 1]!.count) throw new DrawError("wrong_stage");

  const valid =
    (partial ? positions.length >= 1 && positions.length <= spec.count : positions.length === spec.count) &&
    positions.every((p) => Number.isInteger(p) && p >= 0 && p < deck.order.length) &&
    new Set(positions).size === positions.length;
  if (!valid) throw new DrawError("bad_positions");

  const isLast = stageIndex === plan.length - 1 && positions.length === spec.count;
  // Completes the reading only if these picks are the ones stored for its last stage.
  const complete = () =>
    db
      .update(schema.drawSession)
      .set({ status: "complete", completedAt: now })
      .where(
        and(
          eq(schema.drawSession.id, session.id),
          eq(schema.drawSession.status, "picking"),
          sql`exists (select 1 from draw_deck where session_id = ${session.id} and stage = ${stage} and picks = ${pgInts(positions)}::integer[])`
        )
      )
      .returning({ id: schema.drawSession.id });

  let current = deck;
  let status = session.status;
  const before = deck.picks ?? [];
  if (before.length < positions.length && beginsWith(positions, before)) {
    const save = db
      .update(schema.drawDeck)
      .set({ picks: positions })
      .where(and(eq(schema.drawDeck.sessionId, session.id), eq(schema.drawDeck.stage, stage), sql`${schema.drawDeck.picks} = ${pgInts(before)}::integer[]`))
      .returning();
    // Saving the picks and completing the reading: one request, in order.
    const [saved, completed] = isLast && status === "picking" ? await runInOrder(db, [save, complete()] as const) : [await save, []];
    if (completed.length) status = "complete";
    current = saved[0] ?? (await decksFor(db, session.id)).find((d) => d.stage === stage) ?? deck;
  }
  if (!beginsWith(current.picks ?? [], positions)) throw new DrawError("stage_done");
  // Someone else saved the same picks first: make sure the reading is complete.
  if (isLast && status === "picking") {
    await complete();
    status = "complete";
  }
  return { cards: deckView(current, session.upright === true).cards, status };
}

/** A reading as its owner may see it. Orders, orientations and salts appear only once it is complete. */
/** The query behind `getReading` (the session, if it is the actor's, with its decks), for batching. */
export function getReadingQuery(db: AnyDb, actor: Actor, sessionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) throw new DrawError("not_found");
  return db.select(withDecks).from(schema.drawSession).where(and(eq(schema.drawSession.id, sessionId), ownerFilter(actor))).limit(1);
}

/** The reading from `getReadingQuery`'s rows; `not_found` if it isn't there (or isn't theirs). */
export function getReadingShape(rows: (SessionRow & { decks: DeckJson[]; guidance?: GuidanceJson | null; upright?: boolean | null })[]): Reading {
  const s = rows[0];
  if (!s || s.status === "deleted") throw new DrawError("not_found");
  const decks = toDecks(s.decks);
  // Read upright: the cards show and read upright; `reveal` keeps the sealed orientations, so Verify still checks them.
  const base: Reading = {
    ...startResult(s, decks, s.guidance ?? null, s.upright),
    localDay: s.localDay,
    private: s.private,
    kind: s.kind,
    createdAt: s.createdAt.toISOString(),
    completedAt: s.completedAt ? s.completedAt.toISOString() : null
  };
  if (s.status !== "complete") return base;
  return { ...base, reveal: decks.map((d) => ({ stage: d.stage, order: d.order, orientations: d.orientations as Orientation[], salt: d.salt })) };
}

/** A reading the actor owns, with everything the reading page shows. One query. */
export async function getReading(db: AnyDb, actor: Actor, sessionId: string, _now: Date = new Date()): Promise<Reading> {
  return getReadingShape(await getReadingQuery(db, actor, sessionId));
}


/**
 * Starts a seasonal spread (Plan 5 Part 4b) for this season key, or returns the one already drawn: once per season,
 * whatever happens later (a deleted one stays, so the season can't be drawn again). The caller checks the season is
 * open for this person today and switched on. Two requests: the insert (skipped if the key is taken), then the read.
 */
export async function startSeason(db: AnyDb, actor: { userId: string; timeZone: string }, key: string, now: Date = new Date()): Promise<StartResult> {
  if (!seasonOf(key)) throw new DrawError("not_found");
  const timeZone = isTimeZone(actor.timeZone) ? actor.timeZone : "UTC";
  const [{ reversal_rate: rate }, choice] = await Promise.all([getSettings(db, ["reversal_rate"] as const), drawChoiceFor(db, actor.userId)]);
  const drawDeck = choice.deck;
  const [deck, guidance] = await Promise.all([createDeck(stagesFor("one", drawDeck)[0]!.cards, rate), choice.guidance ? sealGuidance(choice.guidance) : Promise.resolve(null)]);
  const at = now.toISOString();
  await db.execute(sql`
    with s as (
      insert into draw_session (id, user_id, spread, local_day, time_zone, kind, season, deck, created_at)
      values (${crypto.randomUUID()}::uuid, ${actor.userId}, 'season', ${localDay(now, timeZone)}::date, ${timeZone}, 'season', ${key}, ${drawDeck}, ${at}::timestamptz)
      on conflict (user_id, season) where kind = 'season' do nothing
      returning id
    ), d as (
      insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
      select s.id, 'single', x."order", x.orientations, x.salt, x.fingerprint
      from s, jsonb_to_record(${JSON.stringify(deck)}::text::jsonb) as x("order" text[], orientations text[], salt text, fingerprint text)
    )
    insert into guidance_card (session_id, role, source, "order", salt, fingerprint)
    select s.id, x.role, 'sealed', x."order", x.salt, x.fingerprint
    from s, jsonb_to_record(${guidance ? JSON.stringify(guidance) : null}::text::jsonb) as x(role text, "order" text[], salt text, fingerprint text)
    where ${guidance ? JSON.stringify(guidance) : null}::text is not null`);
  const [row] = await db.select(withDecks).from(schema.drawSession).where(and(eq(schema.drawSession.userId, actor.userId), eq(schema.drawSession.season, key), eq(schema.drawSession.kind, "season"))).limit(1);
  if (!row) throw new DrawError("not_found");
  if (row.status === "deleted") throw new DrawError("daily_limit", { deleted: true });
  if (row.status === "complete") throw new DrawError("daily_limit", { sessionId: row.id });
  return startResult(row, toDecks(row.decks), row.guidance ?? null, row.upright);
}

/**
 * Picks the reading's sealed guidance card (spec 2026-12-09 §6.2): the reading must be the actor's. Theme cards are
 * picked before the tarot, Advice cards once it's complete (`wrong_stage` otherwise). Two requests.
 */
export async function pickGuidance(db: AnyDb, actor: Actor, sessionId: string, position: number, now: Date = new Date()): Promise<{ card: { id: string; position: number } }> {
  const [session] = await getReadingQuery(db, actor, sessionId);
  if (!session || session.status === "deleted") throw new DrawError("not_found");
  return { card: await pickGuidanceCard(db, { id: session.id, status: session.status, guidance: session.guidance ?? null }, position, now) };
}

/**
 * Sets (or clears) the area a signed-in person reads one of their free draws for (professional reader plan, Part 3).
 * Members only: guests and partners have no focus. Daily draws only; a deleted reading is not found.
 */
export async function setFocus(db: AnyDb, actor: Actor, sessionId: string, focus: Focus | null): Promise<{ focus: Focus | null }> {
  if (actor.kind !== "user" || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new DrawError("not_found");
  const rows = await db
    .update(schema.drawSession)
    .set({ focus })
    .where(and(eq(schema.drawSession.id, sessionId), eq(schema.drawSession.userId, actor.userId), eq(schema.drawSession.kind, "daily"), sql`${schema.drawSession.status} <> 'deleted'`))
    .returning({ focus: schema.drawSession.focus });
  if (!rows.length) throw new DrawError("not_found");
  return { focus: rows[0]!.focus ?? null };
}
