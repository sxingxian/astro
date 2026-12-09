import { GUIDANCE_CHOICES, isDrawDeck, type DrawDeckId, type GuidanceChoice } from "@astro/cards";
import { and, eq, isNull, lt, ne, or, schema, type AnyDb } from "@astro/db";
import { isBirthday, isTimeZone } from "@astro/draw";
import { HttpError } from "@astro/server";
import { deckOfferedSql, guidanceOfferedSql } from "./deck-choice";

const WEEK = 7 * 86_400_000;

export { takePasswordAttempt } from "@astro/server";

export type TimeZoneResult = { ok: true } | { ok: false; nextChange: string };

/**
 * Changes the timezone at most once every 7 days. The update is conditional, so concurrent requests
 * can't each succeed.
 */
export async function setTimeZone(db: AnyDb, userId: string, timeZone: string, now: Date = new Date()): Promise<TimeZoneResult> {
  if (!isTimeZone(timeZone)) throw new RangeError("not a timezone");
  const cutoff = new Date(now.getTime() - WEEK);
  const updated = await db
    .update(schema.user)
    .set({ timeZone, timeZoneChangedAt: now })
    .where(and(eq(schema.user.id, userId), or(isNull(schema.user.timeZoneChangedAt), lt(schema.user.timeZoneChangedAt, cutoff))))
    .returning({ id: schema.user.id });
  if (updated.length) return { ok: true };
  const [row] = await db.select({ tz: schema.user.timeZone, at: schema.user.timeZoneChangedAt }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
  if (row?.tz === timeZone) return { ok: true };
  return { ok: false, nextChange: new Date((row?.at ?? now).getTime() + WEEK).toISOString() };
}

export { MAX_PASSWORD_ATTEMPTS } from "@astro/server";


/** A birthday can change once every 300 days (Plan 5 Part 4b), so it can't be moved to open a birthday spread at will. */
export const BIRTHDAY_CHANGE_DAYS = 300;

export type BirthdayResult = { ok: true } | { ok: false; nextChange: string };

/** Saves the month and day of the person's birthday. The first save is free; a change needs 300 days since the last. */
export async function setBirthday(db: AnyDb, userId: string, birthday: string, now: Date = new Date()): Promise<BirthdayResult> {
  if (!isBirthday(birthday)) throw new RangeError("not a birthday");
  const span = BIRTHDAY_CHANGE_DAYS * 86_400_000;
  const u = schema.user;
  const updated = await db
    .update(u)
    .set({ birthday, birthdaySetAt: now })
    .where(and(eq(u.id, userId), or(isNull(u.birthday), ne(u.birthday, birthday)), or(isNull(u.birthdaySetAt), lt(u.birthdaySetAt, new Date(now.getTime() - span)))))
    .returning({ id: u.id });
  if (updated.length) return { ok: true };
  const [row] = await db.select({ birthday: u.birthday, at: u.birthdaySetAt }).from(u).where(eq(u.id, userId)).limit(1);
  if (row?.birthday === birthday) return { ok: true };
  return { ok: false, nextChange: new Date((row?.at ?? now).getTime() + span).toISOString() };
}

/**
 * Saves the deck the person's sealed draws use from their next draw (Astro Marseille). Only while the owner offers
 * it: one conditional update, so the switch is checked in the same statement. Refused with `409 deck_off` otherwise.
 */
export async function setDeck(db: AnyDb, userId: string, deck: DrawDeckId): Promise<void> {
  if (!isDrawDeck(deck)) throw new RangeError("not a draw deck");
  const updated = await db.update(schema.user).set({ deck }).where(and(eq(schema.user.id, userId), deckOfferedSql)).returning({ id: schema.user.id });
  if (!updated.length) throw new HttpError(409, "deck_off");
}

/** The guidance card role chosen on Today (Theme, Advice or None), used from the next draw. Only while it's offered. */
export async function setGuidanceRole(db: AnyDb, userId: string, choice: GuidanceChoice): Promise<void> {
  if (!GUIDANCE_CHOICES.includes(choice)) throw new RangeError("not a guidance choice");
  const updated = await db.update(schema.user).set({ guidanceRole: choice }).where(and(eq(schema.user.id, userId), guidanceOfferedSql)).returning({ id: schema.user.id });
  if (!updated.length) throw new HttpError(409, "guidance_off");
}
