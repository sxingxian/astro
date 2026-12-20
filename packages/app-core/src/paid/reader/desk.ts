import { emailWording } from "../../copy";
import { and, eq, rowsOf, schema, sql, type AnyDb, type SQL } from "@astro/db";
import { emailSpread, getSettings, HttpError, readerOfferedEmail, type Mail } from "@astro/server";
import { readerStatus } from "../../readers";
import { drawnCards } from "../cards";
import type { DrawnForPrompt } from "../prompts";
import type { Draft } from "../replies";
import { readerAvailable } from "./checkout";
import { guidanceDrawnSql, oracleReaderOkSql, paidGuidance } from "../guidance";
import type { GuidanceSeal } from "@astro/cards";
import type { StoredBirth, ZiweiChart } from "@astro/ziwei";
import { openSnapshot, type ZiweiScope, type ZiweiTiming } from "../ziwei";
import { openBirth } from "../ziwei-birth";

/** How desk changes tell people: send an email, with links into the app. */
export interface Notify {
  mail: (m: Mail) => Promise<void>;
  appUrl: string;
}
export const noNotify: Notify = { mail: async () => {}, appUrl: "" };

const H = 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * The person's first name only: readers never see the full name or the email. A Zi Wei request shows no name at all
 * (owner decision 9 Dec): readers see its ZW- number instead.
 */
const FIRST_NAME = sql`case when r.service = 'ziwei' then '' else split_part(trim(u.name), ' ', 1) end`;

/** A Zi Wei request's number: ZW- and 4 characters of the reading id (a label, not a count). */
export const zwNumber = (id: string) => `ZW-${id.replace(/-/g, "").slice(0, 4).toUpperCase()}`;

/**
 * True when a reader may take this reading: it isn't Zi Wei, or the reader is approved for Zi Wei (spec §10). Like the
 * oracle rule, it gates only new hands (claims, routing, assignment): removing an approval leaves held requests alone.
 * `serviceSql` is the reading's service column and `readerSql` the reader's id, both written out in full.
 */
export const ziweiReaderOkSql = (serviceSql: string, readerSql: SQL) =>
  sql`(${sql.raw(serviceSql)} <> 'ziwei' or coalesce((select p.reads_ziwei and p.ziwei_approved_at is not null from reader_profile p where p.user_id = ${readerSql}), false))`;

/** A reader who may work the desk: holds the reader role, accepted the current guidelines, and has an approved profile. */
export async function activeReader(db: AnyDb, readerId: string): Promise<void> {
  const [s, approved] = await Promise.all([
    readerStatus(db, readerId),
    db.select({ at: schema.readerProfile.approvedAt }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId))
  ]);
  if (!s.reader || !s.accepted || !approved[0]?.at) throw new HttpError(404, "not_found");
}

/**
 * Sends a queued reading on: to the reader the person chose while that reader is still approved and taking
 * requests (`offered`, for `reader_accept_hours`, and the reader is emailed), otherwise it stays in the open queue.
 * Acts only on a `queued` reading with no reader yet.
 */
export async function routeRequest(db: AnyDb, notify: Notify, readingId: string, now: Date): Promise<"offered" | "queued"> {
  const pr = schema.paidReading;
  const [r] = await db.select({ chosen: pr.chosenReaderId, userId: pr.userId }).from(pr).where(and(eq(pr.id, readingId), eq(pr.status, "queued"), sql`${pr.readerId} is null`));
  if (!r?.chosen || r.chosen === r.userId || !(await readerAvailable(db, r.chosen))) return "queued";
  const { reader_accept_hours: hours } = await getSettings(db, ["reader_accept_hours"] as const);
  const moved = rowsOf<{ email: string; locale: string; first_name: string; spread: "one" | "three" | null; service: "tarot" | "ziwei" | "oracle" }>(
    await db.execute(sql`
      update paid_reading r set status = 'offered', offer_until = ${new Date(now.getTime() + hours * H).toISOString()}::timestamptz, progress_at = ${now.toISOString()}::timestamptz
      from "user" u, "user" ru
      where r.id = ${readingId}::uuid and r.status = 'queued' and r.reader_id is null and u.id = r.user_id and ru.id = r.chosen_reader_id
        and ${oracleReaderOkSql("r.id", sql`r.chosen_reader_id`)} and ${ziweiReaderOkSql("r.service", sql`r.chosen_reader_id`)}
      returning ru.email, ru.locale, ${FIRST_NAME} as first_name, r.spread, r.service`)
  );
  const m = moved[0];
  if (!m) return "queued";
  const ziwei = m.service === "ziwei";
  await notify.mail(readerOfferedEmail(m.email, ziwei ? zwNumber(readingId) : m.first_name || "Someone", emailSpread(m.service, m.spread), hours, `${notify.appUrl}/desk`, await emailWording(db, m.locale))).catch(() => console.error("astro-api: offer email not sent", readingId));
  return "offered";
}

/**
 * A reader reading leaves the person's hands (paid with "reader picks", or the person's cards are all picked):
 * the deadline starts now, and the request goes to its reader or the queue. Only from `from`, so it happens once.
 */
export async function handOff(db: AnyDb, notify: Notify, readingId: string, from: "awaiting_payment" | "picking", now: Date, paid?: { paymentIntent: string | null }): Promise<boolean> {
  const pr = schema.paidReading;
  const s = await getSettings(db, ["reader_deadline_hours", "ziwei_reader_deadline_hours"] as const);
  // A Zi Wei request has its own deadline (default 72 hours: a chart takes longer than three cards).
  const deadlineAt = sql`case when ${pr.service} = 'ziwei' then ${new Date(now.getTime() + s.ziwei_reader_deadline_hours * H).toISOString()}::timestamptz else ${new Date(now.getTime() + s.reader_deadline_hours * H).toISOString()}::timestamptz end`;
  const set = paid ? { status: "queued" as const, paidAt: now, paymentIntent: paid.paymentIntent, deadlineAt, progressAt: now } : { status: "queued" as const, pickedAt: now, deadlineAt, progressAt: now };
  // From picking, only once the guidance card (if any) is drawn too.
  const states = from === "awaiting_payment" ? sql`${pr.status} in ('awaiting_payment', 'expired')` : sql`${pr.status} = 'picking' and ${guidanceDrawnSql('"paid_reading"."id"')}`;
  const moved = await db.update(pr).set(set).where(and(eq(pr.id, readingId), eq(pr.kind, "reader"), states)).returning({ id: pr.id });
  if (!moved.length) return false;
  await routeRequest(db, notify, readingId, now);
  return true;
}

/**
 * One compare-and-set that gives a reading to a reader: `reader_picking` while the reader still has cards to draw
 * (none yet, or a draw a previous reader left half done), otherwise `claimed`, held for `reader_hold_hours` but never past the deadline. Zero rows means another
 * reader (or a change of state) got there first.
 */
async function take(db: AnyDb, readerId: string, readingId: string, now: Date, from: SQL): Promise<void> {
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const { reader_hold_hours: hours } = await getSettings(db, ["reader_hold_hours"] as const);
  const hold = new Date(now.getTime() + hours * H).toISOString();
  const done = rowsOf(
    await db.execute(sql`
      update paid_reading set
        status = case when picked_by = 'reader' and not exists (select 1 from draw_session ds where ds.id = draw_session_id and ds.status = 'complete') then 'reader_picking' else 'claimed' end,
        reader_id = ${readerId}, offer_until = null, hold_warned_at = null,
        hold_until = least(${hold}::timestamptz, coalesce(deadline_at, ${hold}::timestamptz)),
        progress_at = ${now.toISOString()}::timestamptz
      where id = ${readingId}::uuid and kind = 'reader' and reader_id is null and user_id <> ${readerId} and ${from}
        and ${ziweiReaderOkSql("paid_reading.service", sql`${readerId}`)}
      returning id`)
  );
  if (!done.length) throw new HttpError(409, "taken");
}

/** The chosen reader takes an offered request. */
export async function accept(db: AnyDb, readerId: string, readingId: string, now: Date): Promise<void> {
  await activeReader(db, readerId);
  await take(db, readerId, readingId, now, sql`status = 'offered' and chosen_reader_id = ${readerId}`);
}

/**
 * Any active reader takes a request from the open queue: a new request, or a follow-up its reader missed (they
 * answer it before its deadline, seeing the original reading).
 */
export async function claim(db: AnyDb, readerId: string, readingId: string, now: Date): Promise<void> {
  await activeReader(db, readerId);
  try {
    await take(db, readerId, readingId, now, sql`status = 'queued' and ${oracleReaderOkSql('"paid_reading"."id"', sql`${readerId}`)}`);
  } catch (e) {
    if (!(e instanceof HttpError && e.code === "taken")) throw e;
    const { reader_hold_hours: hours } = await getSettings(db, ["reader_hold_hours"] as const);
    const done = rowsOf(
      await db.execute(sql`
        update paid_reading set reader_id = ${readerId}, hold_warned_at = null, progress_at = ${now.toISOString()}::timestamptz,
          hold_until = least(${new Date(now.getTime() + hours * H).toISOString()}::timestamptz, hold_until)
        where id = ${readingId}::uuid and kind = 'reader' and status = 'follow_up' and reader_id is null and user_id <> ${readerId}
          and hold_until > ${now.toISOString()}::timestamptz and ${oracleReaderOkSql('"paid_reading"."id"', sql`${readerId}`)}
          and ${ziweiReaderOkSql("paid_reading.service", sql`${readerId}`)}
        returning id`)
    );
    if (!done.length) throw e;
  }
}

/** The chosen reader turns an offer down: it goes to the open queue (not a miss). */
export async function pass(db: AnyDb, readerId: string, readingId: string, now: Date): Promise<void> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const done = await db
    .update(pr)
    .set({ status: "queued", offerUntil: null, progressAt: now })
    .where(and(eq(pr.id, readingId), eq(pr.status, "offered"), eq(pr.chosenReaderId, readerId), sql`${pr.readerId} is null`))
    .returning({ id: pr.id });
  if (!done.length) throw new HttpError(409, "taken");
}

/** A reader gives back a request they hold: back to the queue, counted as a miss, their draft dropped. */
export async function release(db: AnyDb, readerId: string, readingId: string, now: Date): Promise<void> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const done = await db
    .update(pr)
    .set({ status: "queued", readerId: null, holdUntil: null, holdWarnedAt: null, replyDraft: null, checkNotes: null, misses: sql`${pr.misses} + 1`, progressAt: now })
    .where(and(eq(pr.id, readingId), eq(pr.readerId, readerId), sql`${pr.status} in ('claimed', 'reader_picking')`))
    .returning({ id: pr.id });
  if (!done.length) throw new HttpError(409, "taken");
}

export interface QueueItem {
  id: string;
  /** Empty for a Zi Wei request, which shows its number instead. */
  firstName: string;
  /** A tarot request's spread; null for Zi Wei. */
  spread: "one" | "three" | null;
  /** A Zi Wei request: its ZW- number and what it reads. */
  ziwei: { number: string; scope: ZiweiScope } | null;
  pickedBy: "person" | "reader";
  dueAt: string | null;
  /** A follow-up its reader missed, open to any reader. */
  followUp: boolean;
  /** Comes with a guidance card (oracle readers only). */
  guidance: boolean;
  /** An Oracle reading (spec 2026-12-20 §7): Astro Oracle cards alone, for oracle readers only. */
  oracle: boolean;
}
export interface OfferedItem extends QueueItem {
  question: string;
  offerUntil: string | null;
}
export interface MineItem extends QueueItem {
  question: string;
  status: string;
  holdUntil: string | null;
  followUpQuestion: string | null;
  /** The checkers sent the reply back: their notes are on the request. */
  flagged: boolean;
}
export interface DeskLists {
  offered: OfferedItem[];
  queue: QueueItem[];
  mine: MineItem[];
}

type Row = {
  id: string;
  first_name: string;
  spread: "one" | "three" | null;
  ziwei_scope: ZiweiScope | null;
  picked_by: "person" | "reader";
  deadline_at: string | null;
  follow_up: boolean;
  question?: string;
  offer_until?: string | null;
  status?: string;
  hold_until?: string | null;
  follow_up_question?: string | null;
  flagged?: boolean;
  guidance?: boolean;
  oracle?: boolean;
};
const iso = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString() : null);
const base = (r: Row): QueueItem => ({ id: r.id, firstName: r.first_name, spread: r.spread, ziwei: r.ziwei_scope ? { number: zwNumber(r.id), scope: r.ziwei_scope } : null, pickedBy: r.picked_by, dueAt: iso(r.follow_up ? r.hold_until : r.deadline_at), followUp: Boolean(r.follow_up), guidance: Boolean(r.guidance), oracle: Boolean(r.oracle) });

/**
 * A reader's desk: requests offered to them, the open queue (first name, spread and due time only: no question
 * until claimed) and what they hold. Never the person's email or full name.
 */
export async function deskLists(db: AnyDb, readerId: string, now: Date): Promise<DeskLists> {
  await activeReader(db, readerId);
  const [offered, queue, mine] = await Promise.all([
    db.execute(sql`select r.id, ${FIRST_NAME} as first_name, r.spread, r.ziwei_scope, r.picked_by, r.deadline_at, false as follow_up, r.question, r.offer_until, exists (select 1 from guidance_card g where g.paid_reading_id = r.id) as guidance, r.service = 'oracle' as oracle
      from paid_reading r join "user" u on u.id = r.user_id
      where r.kind = 'reader' and r.status = 'offered' and r.chosen_reader_id = ${readerId} order by r.offer_until limit 50`),
    db.execute(sql`select r.id, ${FIRST_NAME} as first_name, r.spread, r.ziwei_scope, r.picked_by, r.deadline_at, r.status = 'follow_up' as follow_up, r.hold_until, exists (select 1 from guidance_card g where g.paid_reading_id = r.id) as guidance, r.service = 'oracle' as oracle
      from paid_reading r join "user" u on u.id = r.user_id
      where r.kind = 'reader' and r.reader_id is null and r.user_id <> ${readerId}
        and (r.status = 'queued' or (r.status = 'follow_up' and r.hold_until > ${now.toISOString()}::timestamptz))
        and ${oracleReaderOkSql("r.id", sql`${readerId}`)} and ${ziweiReaderOkSql("r.service", sql`${readerId}`)}
      order by coalesce(r.hold_until, r.deadline_at) nulls last limit 50`),
    db.execute(sql`select r.id, ${FIRST_NAME} as first_name, r.spread, r.ziwei_scope, r.picked_by, r.deadline_at, r.status = 'follow_up' as follow_up, r.question, r.status, r.hold_until, r.follow_up_question, coalesce(r.check_notes->>'kind' = 'flagged', false) as flagged, exists (select 1 from guidance_card g where g.paid_reading_id = r.id) as guidance, r.service = 'oracle' as oracle
      from paid_reading r join "user" u on u.id = r.user_id
      where r.kind = 'reader' and r.reader_id = ${readerId} and r.status in ('claimed', 'reader_picking', 'checking', 'follow_up') order by r.deadline_at nulls last limit 50`)
  ]);
  return {
    offered: rowsOf<Row>(offered).map((r) => ({ ...base(r), question: r.question ?? "", offerUntil: iso(r.offer_until) })),
    queue: rowsOf<Row>(queue).map(base),
    mine: rowsOf<Row>(mine).map((r) => ({ ...base(r), question: r.question ?? "", status: r.status ?? "", holdUntil: iso(r.hold_until), followUpQuestion: r.follow_up_question ?? null, flagged: Boolean(r.flagged) }))
  };
}

/** A reader leaving (role given up or removed, account deleted): their requests go back to readers at once. */
export async function releaseAllFor(db: AnyDb, readerId: string, _now: Date): Promise<number> {
  const [r] = rowsOf<{ n: number }>(await db.execute(sql`select release_reader_requests(${readerId}) as n`));
  return Number(r?.n ?? 0);
}

/** "Taking requests" on or off. Turning it off sends offers waiting for this reader to the queue; held work stays. */
export async function setTaking(db: AnyDb, readerId: string, taking: boolean, now: Date): Promise<void> {
  await activeReader(db, readerId);
  await db.update(schema.readerProfile).set({ takingRequests: taking, updatedAt: now }).where(eq(schema.readerProfile.userId, readerId));
  if (taking) return;
  const pr = schema.paidReading;
  await db
    .update(pr)
    .set({ status: "queued", offerUntil: null, progressAt: now })
    .where(and(eq(pr.kind, "reader"), eq(pr.status, "offered"), eq(pr.chosenReaderId, readerId), sql`${pr.readerId} is null`));
}

export interface DeskRequest {
  id: string;
  firstName: string;
  question: string;
  spread: "one" | "three" | null;
  /** An Oracle reading (spec 2026-12-20 §7, board W9): its cards are Astro Oracle's, always upright. */
  oracle: boolean;
  status: string;
  pickedBy: "person" | "reader";
  drawSource: "sealed" | "reader_deck" | null;
  /** Each stage's deck size and the positions picked so far (for picking from the sealed deck). */
  deck: { stage: string; size: number; picks: number[] }[];
  /** The drawn cards with Astro's meanings, once the draw is complete. */
  cards: DrawnForPrompt[];
  draft: Draft | null;
  checkNotes: unknown;
  holdUntil: string | null;
  deadlineAt: string | null;
  offerUntil: string | null;
  locked: boolean;
  checkDefault: boolean;
  /** The delivered reply, when answering the follow-up. */
  reply: Draft | null;
  followUp: { question: string; draft: string | null } | null;
  /**
   * The guidance card the person drew (spec 2026-12-09 §6.4, G14): the card once drawn, and the role this reader chose
   * (null until they choose; Send waits for it). Readers see it, never draw it. Two cards: role "both", the first
   * card the Theme and `adviceCardId` the Advice (spec 2026-12-20 §6).
   */
  guidance: { cardId: string | null; role: GuidanceSeal | null; adviceCardId?: string | null } | null;
  /**
   * A Zi Wei request (Part D2): its number, what it reads, the chart and timing it was bought with, and the birth details
   * the chart was cast from. The birth details only while this reader holds it (not on an offer), and gone once it closes.
   */
  ziwei: { number: string; scope: ZiweiScope; chart: ZiweiChart; timing: ZiweiTiming; asOf: string; birth: StoredBirth | null } | null;
}

const SIZES: Record<"one" | "three", { stage: string; size: number; picks: number[] }[]> = {
  one: [{ stage: "single", size: 78, picks: [] }],
  three: [
    { stage: "majors", size: 22, picks: [] },
    { stage: "minors", size: 56, picks: [] }
  ]
};

/**
 * One request as its reader sees it: offered to them, or held by them. The person's first name and question, the
 * cards and meanings, the draft and the checkers' notes. Never the person's email or full name. Anyone else: 404.
 */
/** `locale`: the reader's own language, for the card names and meanings the Desk shows them. */
export async function deskRequest(db: AnyDb, readerId: string, readingId: string, locale: "en" | "zh" = "en", ziweiKey?: string): Promise<DeskRequest> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const [r] = rowsOf<{
    id: string;
    first_name: string;
    question: string;
    spread: "one" | "three" | null;
    ziwei_scope: ZiweiScope | null;
    oracle: boolean;
    status: string;
    picked_by: "person" | "reader";
    draw_session_id: string | null;
    draw_status: string | null;
    source: "sealed" | "reader_deck" | null;
    reply_draft: Draft | null;
    check_notes: unknown;
    hold_until: string | null;
    deadline_at: string | null;
    offer_until: string | null;
    reply: Draft | null;
    follow_up_question: string | null;
    follow_up_draft: string | null;
  }>(
    await db.execute(sql`
      select r.id, ${FIRST_NAME} as first_name, r.question, r.spread, r.ziwei_scope, r.service = 'oracle' as oracle, r.status, r.picked_by, r.draw_session_id, ds.status as draw_status, ds.source,
        r.reply_draft, r.check_notes, r.hold_until, r.deadline_at, r.offer_until, r.reply, r.follow_up_question, r.follow_up_draft
      from paid_reading r join "user" u on u.id = r.user_id left join draw_session ds on ds.id = r.draw_session_id
      where r.id = ${readingId}::uuid and r.kind = 'reader' and (
        (r.reader_id = ${readerId} and r.status in ('claimed', 'reader_picking', 'checking', 'follow_up'))
        or (r.status = 'offered' and r.chosen_reader_id = ${readerId}))`)
  );
  if (!r) throw new HttpError(404, "not_found");
  const g = await paidGuidance(db, r.id);
  const [profile] = await db.select({ locked: schema.readerProfile.checkLocked, checkDefault: schema.readerProfile.checkDefault }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  const decks = r.draw_session_id
    ? await db.select({ stage: schema.drawDeck.stage, size: sql<number>`cardinality(${schema.drawDeck.order})`, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, r.draw_session_id))
    : [];
  const ziwei = r.ziwei_scope ? await ziweiView(db, readerId, r.id, r.ziwei_scope, ziweiKey) : null;
  const deck = (r.spread ? SIZES[r.spread] : []).map((d) => {
    const saved = decks.find((x) => x.stage === d.stage);
    return saved ? { stage: d.stage, size: Number(saved.size), picks: saved.picks ?? [] } : d;
  });
  return {
    id: r.id,
    firstName: r.ziwei_scope ? "" : r.first_name || "Someone",
    question: r.question,
    spread: r.spread,
    oracle: Boolean(r.oracle),
    status: r.status,
    pickedBy: r.picked_by,
    drawSource: r.source,
    deck,
    cards: r.spread && r.draw_session_id && r.draw_status === "complete" ? await drawnCards(db, r.draw_session_id, r.spread, locale) : [],
    draft: r.reply_draft,
    checkNotes: r.check_notes,
    holdUntil: iso(r.hold_until),
    deadlineAt: iso(r.deadline_at),
    offerUntil: iso(r.offer_until),
    locked: profile?.locked !== false,
    checkDefault: profile?.checkDefault !== false,
    reply: r.reply,
    followUp: r.follow_up_question ? { question: r.follow_up_question, draft: r.follow_up_draft } : null,
    guidance: g
      ? { cardId: g.pick !== null && g.order ? g.order[g.pick]! : null, role: g.role, ...(g.role === "both" ? { adviceCardId: g.advice_pick != null && g.order ? g.order[g.advice_pick]! : null } : {}) }
      : null,
    ziwei
  };
}

/**
 * A Zi Wei request's chart and timing, plus its birth details only while this reader holds it (never on an offer).
 * Without the key it can't be read: 503.
 */
async function ziweiView(db: AnyDb, readerId: string, id: string, scope: ZiweiScope, key: string | undefined): Promise<NonNullable<DeskRequest["ziwei"]>> {
  if (!key) throw new HttpError(503, "no_service");
  const pr = schema.paidReading;
  const [row] = await db
    .select({ sealed: pr.ziweiSealed, birth: sql<Uint8Array | null>`case when ${pr.readerId} = ${readerId} and ${pr.status} in ('claimed', 'checking', 'follow_up') then ${pr.ziweiBirth} end`.mapWith(pr.ziweiBirth) })
    .from(pr)
    .where(eq(pr.id, id));
  if (!row?.sealed) throw new HttpError(404, "not_found");
  const [snap, details] = await Promise.all([openSnapshot(key, id, row.sealed), row.birth ? openBirth(key, id, row.birth) : Promise.resolve(null)]);
  return { number: zwNumber(id), scope, chart: snap.chart, timing: snap.timing, asOf: snap.asOf, birth: details };
}
