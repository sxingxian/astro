import { GUIDANCE_CHOICES, isDrawDeck, type DrawDeckId, type GuidanceChoice, type GuidanceSeal } from "@astro/cards";
import { and, eq, isNull, lt, ne, or, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { isBirthday, isTimeZone } from "@astro/draw";
import { HttpError } from "@astro/server";
import { deckOfferedSql, guidanceOfferedSql, oracleOfferedSql, READ_MODES, type ReadMode } from "./deck-choice";
import { sealGuidance } from "./draw/guidance";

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

/**
 * The guidance card role chosen on Today (Theme, Advice or None), used from the next draw. Only while it's offered.
 * Theme or Advice means reading Tarot + Oracle; None means tarot only (spec 2026-12-20 §4).
 */
export async function setGuidanceRole(db: AnyDb, userId: string, choice: GuidanceChoice, now: Date = new Date()): Promise<{ kept: number }> {
  if (!GUIDANCE_CHOICES.includes(choice)) throw new RangeError("not a guidance choice");
  const readMode = choice === "none" ? "tarot" : "both";
  const updated = await db.update(schema.user).set({ guidanceRole: choice, readMode }).where(and(eq(schema.user.id, userId), guidanceOfferedSql)).returning({ id: schema.user.id });
  if (!updated.length) throw new HttpError(409, "guidance_off");
  return applyGuidanceToOpenReadings(db, userId, choice, now);
}

/**
 * The way to read chosen on Today (spec 2026-12-20 §4): Tarot, Oracle or Tarot + Oracle, kept for next time. Oracle
 * needs Oracle readings offered, Tarot + Oracle needs guidance cards offered (409 `oracle_off` / `guidance_off`).
 * Tarot + Oracle uses the person's guidance role (Advice when they had chosen None). Like the role, the choice reaches
 * open, untouched tarot draws: Tarot removes their guidance card, Tarot + Oracle seals one. Oracle leaves them alone.
 */
export async function setReadMode(db: AnyDb, userId: string, mode: ReadMode, now: Date = new Date()): Promise<{ kept: number; role: GuidanceSeal }> {
  if (!READ_MODES.includes(mode)) throw new RangeError("not a read mode");
  const offered = mode === "oracle" ? oracleOfferedSql : mode === "both" ? guidanceOfferedSql : sql`true`;
  const [row] = rowsOf<{ role: string }>(
    await db.execute(sql`update "user" set read_mode = ${mode},
        guidance_role = case when ${mode} = 'both' and guidance_role = 'none' then 'advice' else guidance_role end
      where id = ${userId} and ${offered} returning guidance_role as role`)
  );
  if (!row) throw new HttpError(409, mode === "oracle" ? "oracle_off" : "guidance_off");
  const role: GuidanceSeal = row.role === "theme" || row.role === "both" ? row.role : "advice";
  if (mode === "oracle") return { kept: 0, role };
  return { ...(await applyGuidanceToOpenReadings(db, userId, mode === "both" ? role : "none", now)), role };
}

/**
 * Opening a draw starts it and seals its guidance card, so a choice changed afterwards must reach readings that are
 * open but untouched: no tarot card and no guidance card picked yet. Nothing has been seen, so swapping the role,
 * removing the card or sealing a fresh one is fair. A reading with any card picked keeps its guidance card; `kept`
 * counts those whose card differs from the new choice, so Today can say the choice applies from the next draw.
 * Daily draws and seasonal spreads only (paid readings carry their own card; own-deck logs choose theirs).
 */
async function applyGuidanceToOpenReadings(db: AnyDb, userId: string, choice: GuidanceChoice, now: Date): Promise<{ kept: number }> {
  const open = rowsOf<{ id: string; untouched: boolean; role: string | null }>(
    await db.execute(sql`
      select s.id, s.status = 'picking'
          and not exists (select 1 from draw_deck d where d.session_id = s.id and cardinality(d.picks) > 0)
          and not exists (select 1 from guidance_card g where g.session_id = s.id and (g.pick is not null or g.source <> 'sealed')) as untouched,
        (select g.role from guidance_card g where g.session_id = s.id) as role
      from draw_session s
      where s.user_id = ${userId} and s.status = 'picking' and s.kind in ('daily', 'season') and s.spread not like 'oracle%'`)
  );
  let kept = 0;
  for (const r of open) {
    const want = choice === "none" ? null : choice;
    if (r.role === want) continue;
    if (!r.untouched) {
      kept++;
      continue;
    }
    // Each step re-checks that nothing has been picked, so a pick landing meanwhile wins and the card stays.
    const untouched = sql`not exists (select 1 from draw_deck d where d.session_id = ${r.id}::uuid and cardinality(d.picks) > 0)`;
    if (!want) await db.execute(sql`delete from guidance_card where session_id = ${r.id}::uuid and pick is null and ${untouched}`);
    else if (r.role) await db.execute(sql`update guidance_card set role = ${want} where session_id = ${r.id}::uuid and pick is null and ${untouched}`);
    else {
      const g = await sealGuidance(want);
      await db.execute(sql`
        insert into guidance_card (session_id, role, source, "order", salt, fingerprint, created_at)
        select ${r.id}::uuid, ${want}, 'sealed', ${`{${g.order.join(",")}}`}::text[], ${g.salt}, ${g.fingerprint}, ${now.toISOString()}::timestamptz
        where ${untouched}
        on conflict (session_id) do nothing`);
    }
  }
  return { kept };
}
