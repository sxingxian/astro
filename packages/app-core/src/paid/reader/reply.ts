import { GUIDANCE_ROLES, type GuidanceRole } from "@astro/cards";
import { emailWording } from "../../copy";
import { and, eq, gt, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { emailSpread, followUpAnsweredEmail, getSettings, HttpError, noContact, readerFollowUpEmail, readerReadyEmail } from "@astro/server";
import { screenQuestion } from "../screen";
import { parseDraft, type Draft } from "../replies";
import type { Send } from "../types";
import { activeReader, type Notify } from "./desk";
import { recordEarning } from "./earnings";

const DAY = 24 * 3_600_000;
/** Where the person reads it: a Zi Wei reading on the Chart's reading page, a tarot one under Ask. */
const readingPath = (service: "tarot" | "ziwei" | "oracle") => (service === "ziwei" ? "/chart/reading/" : "/ask/");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A reply refused for contact details, naming the box that holds them ("paragraph_2", "closing"). */
export class ContactDetailsError extends HttpError {
  constructor(readonly box: string) {
    super(422, "contact_details", { box });
  }
}

/** A reader's reply within the same limits as an AI reading's (Part 2a): 1–7 paragraphs, a closing question. */
function validReply(reply: unknown, spread: "one" | "three" | "chart"): Draft {
  const parsed = parseDraft(JSON.stringify(reply ?? null), spread);
  if (!parsed || "declined" in parsed) throw new HttpError(422, "bad_reply");
  return { paragraphs: parsed.paragraphs.map((p) => p.trim()), closing: parsed.closing.trim() };
}

/**
 * The reading's spread, if this reader holds it in `status` and the hold hasn't ended. Not their request at all
 * (never was, or moved to another reader): 404, so nobody learns about others' requests. Theirs, but the hold ended
 * or it has moved on: 409 `not_held`.
 */
/** A reply's room: one card 2,000 characters; three pairs, or a Zi Wei decade, year or question, 4,000; a whole Zi Wei chart 6,000. */
type Room = "one" | "three" | "chart";
const ROOM: Record<Room, number> = { one: 2_000, three: 4_000, chart: 6_000 };

async function heldSpread(db: AnyDb, readerId: string, readingId: string, now: Date, status: "claimed" | "follow_up" = "claimed"): Promise<Room> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const [r] = await db
    .select({ spread: pr.spread, service: pr.service, scope: pr.ziweiScope, status: pr.status, holdUntil: pr.holdUntil })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.kind, "reader"), eq(pr.readerId, readerId)));
  if (!r) throw new HttpError(404, "not_found");
  if (r.status !== status || !r.holdUntil || r.holdUntil <= now) throw new HttpError(409, "not_held");
  // A Zi Wei reply has a three-card reading's room, or more for a whole chart (an AI Zi Wei reading has the same limits).
  return r.service === "ziwei" ? (r.scope === "chart" ? "chart" : "three") : r.spread === "celtic" ? "chart" : (r.spread ?? "one");
}

/** Work in progress: up to 7 paragraphs (one more for a guidance card) and a closing, any of them still empty, within the same length limits. */
function validDraft(draft: unknown, spread: Room): Draft {
  const d = draft as { paragraphs?: unknown; closing?: unknown } | null;
  const paragraphs = Array.isArray(d?.paragraphs) ? d.paragraphs : null;
  const closing = typeof d?.closing === "string" ? d.closing : null;
  if (!paragraphs || paragraphs.length < 1 || paragraphs.length > 7 || closing === null || closing.length > 300) throw new HttpError(422, "bad_reply");
  if (!paragraphs.every((p): p is string => typeof p === "string" && p.length <= 1_200)) throw new HttpError(422, "bad_reply");
  if (paragraphs.reduce((n, p) => n + p.length, 0) + closing.length > ROOM[spread]) throw new HttpError(422, "bad_reply");
  return { paragraphs, closing };
}

/** Saves the reader's work in progress. Only the reader holding the request, while they hold it. */
export async function saveDraft(db: AnyDb, readerId: string, readingId: string, draft: unknown, now: Date): Promise<void> {
  const spread = await heldSpread(db, readerId, readingId, now);
  const reply = validDraft(draft, spread);
  const pr = schema.paidReading;
  const saved = await db
    .update(pr)
    .set({ replyDraft: reply })
    .where(and(eq(pr.id, readingId), eq(pr.readerId, readerId), eq(pr.status, "claimed"), gt(pr.holdUntil, now)))
    .returning({ id: pr.id });
  if (!saved.length) throw new HttpError(409, "not_held");
}

/**
 * The reader sends their reply. It may hold no way to reach anyone (every box is checked). With "Check with AI"
 * (always, for a locked reader) it goes to the two checkers first; otherwise it's delivered now. Only while the
 * reader still holds the request: a send after the hold ended, or after it moved to someone else, is refused.
 */
export async function sendReply(deps: { db: AnyDb; send: Send; notify: Notify }, readerId: string, readingId: string, input: { reply: unknown; check: boolean }, now: Date): Promise<"checking" | "ready"> {
  const { db } = deps;
  const spread = await heldSpread(db, readerId, readingId, now);
  const reply = validReply(input.reply, spread);
  reply.paragraphs.forEach((p, i) => {
    if (!noContact(p)) throw new ContactDetailsError(`paragraph_${i + 1}`);
  });
  if (!noContact(reply.closing)) throw new ContactDetailsError("closing");
  const [profile] = await db.select({ locked: schema.readerProfile.checkLocked }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  const check = input.check || profile?.locked !== false;
  // A guidance card's role is the reader's to choose before sending (G14).
  if (rowsOf(await db.execute(sql`select 1 from guidance_card where paid_reading_id = ${readingId}::uuid and role is null`)).length) throw new HttpError(422, "guidance_role");

  const pr = schema.paidReading;
  const held = and(eq(pr.id, readingId), eq(pr.readerId, readerId), eq(pr.status, "claimed"), gt(pr.holdUntil, now));
  if (!check) {
    if (!(await deliver(deps, readingId, now, { held, reply }))) throw new HttpError(409, "not_held");
    return "ready";
  }
  const moved = await db
    .update(pr)
    .set({ status: "checking", replyDraft: reply, checkNotes: null, step: "screen_1", tries: 0, progressAt: now })
    .where(held)
    .returning({ id: pr.id });
  if (!moved.length) throw new HttpError(409, "not_held");
  await deps.send({ readingId, step: "screen_1", tries: 0, since: now.getTime() });
  return "checking";
}

/**
 * Delivers the reply to the person: from the reader's own send (unchecked) or after both checkers passed it.
 * Starts the follow-up window, emails the person (never the question or the reply) and records the earning.
 * One compare-and-set: false if the reading had already moved on.
 */
export async function deliver(
  deps: { db: AnyDb; notify: Notify },
  readingId: string,
  now: Date,
  from: { held: ReturnType<typeof and>; reply: Draft } | { screenTries: number }
): Promise<boolean> {
  const { db } = deps;
  const pr = schema.paidReading;
  const { follow_up_days: days } = await getSettings(db, ["follow_up_days"] as const);
  const unchecked = "reply" in from;
  const moved = await db
    .update(pr)
    .set({
      status: "ready",
      reply: unchecked ? from.reply : sql`${pr.replyDraft}`,
      replyDraft: null,
      replyChecked: !unchecked,
      checkNotes: null,
      step: null,
      tries: 0,
      deliveredAt: now,
      readyAt: now,
      followUpUntil: new Date(now.getTime() + days * DAY),
      progressAt: now
    })
    .where(unchecked ? from.held : and(eq(pr.id, readingId), eq(pr.status, "checking"), eq(pr.step, "screen_2"), eq(pr.tries, from.screenTries)))
    .returning({ id: pr.id, userId: pr.userId, spread: pr.spread, service: pr.service, day: pr.localDay });
  const r = moved[0];
  if (!r) return false;
  await recordEarning(db, readingId, now);
  const [person] = rowsOf<{ email: string; locale: string }>(await db.execute(sql`select email, locale from "user" where id = ${r.userId}`));
  if (person)
    await deps.notify
      .mail(readerReadyEmail(person.email, emailSpread(r.service, r.spread), new Date(`${r.day}T12:00:00Z`), `${deps.notify.appUrl}${readingPath(r.service)}${readingId}`, await emailWording(db, person.locale)))
      .catch(() => console.error("astro-api: reader-ready email not sent", readingId));
  return true;
}

/* ---------- The one follow-up ---------- */

/**
 * The person asks their one follow-up question: on their own delivered reader reading, within `follow_up_days`,
 * screened like the first question. The same reader has `reader_deadline_hours` to answer and is emailed (never the
 * question itself).
 */
export async function askFollowUp(db: AnyDb, notify: Notify, userId: string, readingId: string, question: string, now: Date): Promise<void> {
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const q = question.trim();
  if (q.length < 1 || q.length > 500) throw new HttpError(422, "bad_question");
  if (screenQuestion(q) === "support") throw new HttpError(422, "support");
  if (!noContact(q)) throw new HttpError(422, "contact_details");
  const s = await getSettings(db, ["reader_deadline_hours", "ziwei_reader_deadline_hours"] as const);
  const pr = schema.paidReading;
  const due = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
  const moved = await db
    .update(pr)
    .set({ status: "follow_up", followUpQuestion: q, holdUntil: sql`case when ${pr.service} = 'ziwei' then ${due(s.ziwei_reader_deadline_hours)}::timestamptz else ${due(s.reader_deadline_hours)}::timestamptz end`, holdWarnedAt: null, checkNotes: null, misses: 0, progressAt: now })
    .where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "reader"), eq(pr.status, "ready"), sql`${pr.followUpQuestion} is null`, gt(pr.followUpUntil, now)))
    .returning({ readerId: pr.readerId });
  if (!moved.length) {
    const [mine] = await db.select({ id: pr.id }).from(pr).where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "reader")));
    throw mine ? new HttpError(409, "closed") : new HttpError(404, "not_found");
  }
  const readerId = moved[0]!.readerId;
  if (!readerId) return;
  const [reader] = rowsOf<{ email: string; locale: string }>(await db.execute(sql`select email, locale from "user" where id = ${readerId}`));
  if (reader) await notify.mail(readerFollowUpEmail(reader.email, `${notify.appUrl}/desk`, await emailWording(db, reader.locale))).catch(() => console.error("astro-api: follow-up email not sent", readingId));
}

/**
 * The reader answers the follow-up, with the same rules as a reply: no contact details, and the AI check when asked
 * for (always, for a locked reader). Only the reader holding it, before the hold ends.
 */
export async function answerFollowUp(deps: { db: AnyDb; send: Send; notify: Notify }, readerId: string, readingId: string, answer: string, check: boolean, now: Date): Promise<"checking" | "answered"> {
  const { db } = deps;
  await heldSpread(db, readerId, readingId, now, "follow_up");
  const a = answer.trim();
  if (a.length < 1 || a.length > 2000) throw new HttpError(422, "bad_answer");
  if (!noContact(a)) throw new ContactDetailsError("answer");
  const [profile] = await db.select({ locked: schema.readerProfile.checkLocked }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  const pr = schema.paidReading;
  const held = and(eq(pr.id, readingId), eq(pr.kind, "reader"), eq(pr.readerId, readerId), eq(pr.status, "follow_up"), gt(pr.holdUntil, now));
  if (!check && profile?.locked === false) {
    if (!(await deliverAnswer(deps, readingId, now, { held, answer: a }))) throw new HttpError(409, "not_held");
    return "answered";
  }
  const moved = await db.update(pr).set({ status: "checking", followUpDraft: a, checkNotes: null, step: "screen_1", tries: 0, progressAt: now }).where(held).returning({ id: pr.id });
  if (!moved.length) throw new HttpError(409, "not_held");
  await deps.send({ readingId, step: "screen_1", tries: 0, since: now.getTime() });
  return "checking";
}

/** Gives the person the reader's answer (unchecked, or after both checkers passed it) and emails them. */
export async function deliverAnswer(
  deps: { db: AnyDb; notify: Notify },
  readingId: string,
  now: Date,
  from: { held: ReturnType<typeof and>; answer: string } | { screenTries: number }
): Promise<boolean> {
  const pr = schema.paidReading;
  const direct = "answer" in from;
  const moved = await deps.db
    .update(pr)
    .set({ status: "answered", followUpAnswer: direct ? from.answer : sql`${pr.followUpDraft}`, followUpDraft: null, checkNotes: null, step: null, tries: 0, progressAt: now })
    .where(direct ? from.held : and(eq(pr.id, readingId), eq(pr.status, "checking"), eq(pr.step, "screen_2"), eq(pr.tries, from.screenTries)))
    .returning({ userId: pr.userId, service: pr.service });
  const r = moved[0];
  if (!r) return false;
  const [person] = rowsOf<{ email: string; locale: string }>(await deps.db.execute(sql`select email, locale from "user" where id = ${r.userId}`));
  if (person) await deps.notify.mail(followUpAnsweredEmail(person.email, `${deps.notify.appUrl}${readingPath(r.service)}${readingId}`, await emailWording(deps.db, person.locale))).catch(() => console.error("astro-api: answer email not sent", readingId));
  return true;
}

/**
 * The reader sets whether the guidance card is the theme or the advice (G14). Only the reader holding the request,
 * while they hold it and before it's sent: once delivered (or while being checked) it can't change. Two cards (Both)
 * come with their roles set: the first drawn is the Theme, the second the Advice.
 */
export async function setGuidanceRole(db: AnyDb, readerId: string, readingId: string, role: GuidanceRole, now: Date): Promise<void> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  if (!GUIDANCE_ROLES.includes(role)) throw new HttpError(422, "guidance_role");
  const done = rowsOf(
    await db.execute(sql`
      update guidance_card g set role = ${role}
      from paid_reading r
      where g.role is distinct from 'both' and g.paid_reading_id = r.id and r.id = ${readingId}::uuid and r.kind = 'reader' and r.reader_id = ${readerId}
        and r.status in ('claimed', 'reader_picking') and r.hold_until > ${now.toISOString()}::timestamptz
      returning g.id`)
  );
  if (!done.length) throw new HttpError(409, "not_held");
}
