import { and, eq, gt, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { getSettings, HttpError, noContact, readerReadyEmail } from "@astro/server";
import { parseDraft, type Draft } from "../replies";
import type { Send } from "../types";
import { activeReader, type Notify } from "./desk";
import { recordEarning } from "./earnings";

const DAY = 24 * 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A reply refused for contact details, naming the box that holds them ("paragraph_2", "closing"). */
export class ContactDetailsError extends HttpError {
  constructor(readonly box: string) {
    super(422, "contact_details");
  }
}

/** A reader's reply within the same limits as an AI reading's (Part 2a): 1–6 paragraphs, a closing question. */
function validReply(reply: unknown, spread: "one" | "three"): Draft {
  const parsed = parseDraft(JSON.stringify(reply ?? null), spread);
  if (!parsed || "declined" in parsed) throw new HttpError(422, "bad_reply");
  return { paragraphs: parsed.paragraphs.map((p) => p.trim()), closing: parsed.closing.trim() };
}

/** The reading's spread, if this reader holds it with its cards drawn (`claimed`) and the hold hasn't ended. */
async function heldSpread(db: AnyDb, readerId: string, readingId: string, now: Date): Promise<"one" | "three"> {
  await activeReader(db, readerId);
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const [r] = await db
    .select({ spread: pr.spread })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.kind, "reader"), eq(pr.readerId, readerId), eq(pr.status, "claimed"), gt(pr.holdUntil, now)));
  if (!r) throw new HttpError(409, "not_held");
  return r.spread;
}

/** Saves the reader's work in progress. Only the reader holding the request, while they hold it. */
export async function saveDraft(db: AnyDb, readerId: string, readingId: string, draft: unknown, now: Date): Promise<void> {
  const spread = await heldSpread(db, readerId, readingId, now);
  const reply = validReply(draft, spread);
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
    .returning({ id: pr.id, userId: pr.userId, spread: pr.spread, day: pr.localDay });
  const r = moved[0];
  if (!r) return false;
  await recordEarning(db, readingId, now);
  const [person] = rowsOf<{ email: string }>(await db.execute(sql`select email from "user" where id = ${r.userId}`));
  if (person)
    await deps.notify
      .mail(readerReadyEmail(person.email, r.spread, new Date(`${r.day}T12:00:00Z`), `${deps.notify.appUrl}/ask/${readingId}`))
      .catch(() => console.error("astro-api: reader-ready email not sent", readingId));
  return true;
}
