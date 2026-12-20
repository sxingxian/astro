import { GUIDANCE_SEALS, type GuidanceChoice, type GuidanceSeal } from "@astro/cards";
import { and, eq, rowsOf, schema, sql, type AnyDb, type SQL } from "@astro/db";
import { HttpError } from "@astro/server";
import { guidanceOfferedSql, isOffered } from "../deck-choice";
import { DrawError } from "../draw/errors";
import { pickAdvice, sealGuidance, type GuidanceJson } from "../draw/guidance";

/**
 * The guidance card on a paid reading (spec 2026-12-09 §6.4, Part B). It belongs to the paid reading (a reader-picked
 * reading has no draw until the reader picks), is sealed at checkout, and is always drawn by the person.
 * - AI readings: Theme (drawn before the tarot), Advice (after), or Both (spec 2026-12-20 §6: one before, one after).
 * - Real readers: only a chosen reader who reads oracle cards. One card: no role until the reader sets it on their
 *   Desk. Two cards (role Both): the person draws both, the first is the Theme and the second the Advice.
 *   The person draws it last, or straight after paying when the reader picks the tarot.
 * - "Any reader": no guidance card.
 */

/** What the Ask screen needs: whether guidance cards are offered, and the person's last choice there. */
export async function askGuidance(db: AnyDb, userId: string): Promise<{ offered: boolean; remembered: GuidanceChoice }> {
  const [r] = await db.select({ offered: guidanceOfferedSql, remembered: schema.user.paidGuidance }).from(schema.user).where(eq(schema.user.id, userId));
  return { offered: isOffered(r?.offered), remembered: r?.remembered ?? "none" };
}

/** True when this reader has "I read oracle cards" on. */
export async function readsOracle(db: AnyDb, readerId: string): Promise<boolean> {
  const [r] = await db.select({ on: schema.readerProfile.readsOracle }).from(schema.readerProfile).where(eq(schema.readerProfile.userId, readerId));
  return r?.on === true;
}

/**
 * Checks a checkout's guidance card against the rules (§10): offered; a role for AI; no role for a real reader, and
 * only a chosen reader who reads oracle cards. Remembers the choice where the row was shown (AI, or an oracle reader),
 * so "any reader" and tarot-only readers leave the last choice alone. Returns the role to seal with (null for a real
 * reader), or undefined for no guidance card. A request that breaks a rule is refused (422), never silently changed.
 */
export async function checkoutGuidance(db: AnyDb, input: { userId: string; kind: "ai" | "reader"; readerId: string | null; guidance: { role: GuidanceSeal | null } | null | undefined }): Promise<GuidanceSeal | null | undefined> {
  const [{ offered, remembered }, oracleReader] = await Promise.all([askGuidance(db, input.userId), input.kind === "reader" && input.readerId ? readsOracle(db, input.readerId) : false]);
  const shown = offered && (input.kind === "ai" || oracleReader);
  const want = input.guidance;
  if (!want) {
    if (shown && remembered !== "none") await rememberAskGuidance(db, input.userId, "none");
    return undefined;
  }
  if (!offered) throw new HttpError(422, "guidance_off");
  if (input.kind === "ai") {
    if (!want.role || !GUIDANCE_SEALS.includes(want.role)) throw new HttpError(422, "guidance_role");
    if (remembered !== want.role) await rememberAskGuidance(db, input.userId, want.role);
    return want.role;
  }
  // One card: real readers decide its role. Two cards: Both. "Any reader" and tarot-only readers read tarot only.
  if (want.role !== null && want.role !== "both") throw new HttpError(422, "guidance_role");
  if (!oracleReader) throw new HttpError(422, "guidance_reader");
  if (want.role === "both" ? remembered !== "both" : remembered === "none" || remembered === "both") await rememberAskGuidance(db, input.userId, want.role ?? "advice");
  return want.role;
}

/** A sealed guidance card's tag for matching an open checkout: its role, "reader" for a real reader's, null for none. */
export const guidanceTag = (role: GuidanceSeal | null | undefined): string | null => (role === undefined ? null : (role ?? "reader"));
/** The same tag for a paid reading, inside its own query. */
export const guidanceTagSql = sql<string | null>`(select coalesce(g.role, 'reader') from guidance_card g where g.paid_reading_id = "paid_reading"."id")`;

/** Seals a fresh 52-card shuffle for a paid reading (once). */
export async function sealPaidGuidance(db: AnyDb, readingId: string, role: GuidanceSeal | null): Promise<void> {
  const g = await sealGuidance(role ?? "advice");
  await db.execute(sql`
    insert into guidance_card (paid_reading_id, role, source, "order", salt, fingerprint)
    values (${readingId}::uuid, ${role}, 'sealed', ${`{${g.order.join(",")}}`}::text[], ${g.salt}, ${g.fingerprint})
    on conflict (paid_reading_id) do nothing`);
}

/** Remembers the Ask screen's guidance choice for next time (AI: the role; a reader reading: on as "advice"; off: none). */
export async function rememberAskGuidance(db: AnyDb, userId: string, choice: GuidanceChoice): Promise<void> {
  await db.update(schema.user).set({ paidGuidance: choice }).where(eq(schema.user.id, userId));
}

/** A paid reading's guidance card, as stored. */
export async function paidGuidance(db: AnyDb, readingId: string): Promise<GuidanceJson | null> {
  const [r] = rowsOf<{ g: GuidanceJson | string | null }>(await db.execute(sql`select to_json(g) as g from guidance_card g where g.paid_reading_id = ${readingId}::uuid`));
  const g = r?.g ?? null;
  return typeof g === "string" ? (JSON.parse(g) as GuidanceJson) : g;
}

/**
 * True when a reader may take this reading: it has no guidance card and isn't an Oracle reading (spec 2026-12-20 §7),
 * or the reader reads oracle cards. Readers who turn
 * the setting off keep what they hold or were offered; this only gates new hands (claims, routing, assignment).
 * `idSql` is the paid reading's id column and `readerSql` the reader's id, both written out in full.
 */
export const oracleReaderOkSql = (idSql: string, readerSql: SQL) =>
  sql`((not exists (select 1 from guidance_card g where g.paid_reading_id = ${sql.raw(idSql)}) and not exists (select 1 from paid_reading o where o.id = ${sql.raw(idSql)} and o.service = 'oracle')) or coalesce((select p.reads_oracle from reader_profile p where p.user_id = ${readerSql}), false))`;

/**
 * True when nothing is waiting on the guidance card: none, or already drawn. A paid reading's writing and its hand-off
 * to readers wait for it. `idSql` is the paid reading's id column, written out in full.
 */
export const guidanceDrawnSql = (idSql: string) => sql.raw(`not exists (select 1 from guidance_card g where g.paid_reading_id = ${idSql} and (g.pick is null or (g.role = 'both' and g.advice_pick is null)))`);

/**
 * The person draws their paid reading's guidance card. AI Theme cards come before the tarot; AI Advice cards and real
 * readers' cards come after it; with the reader picking the tarot, straight after paying. Both: the first pick is the
 * Theme card (an AI's before the tarot), the second the Advice card. Returns the card, and whether every card the
 * person picks is now drawn (the reading then moves on).
 */
export async function pickPaidGuidance(db: AnyDb, userId: string, readingId: string, position: number, now: Date): Promise<{ card: { id: string; position: number; role?: "theme" | "advice" }; ready: boolean }> {
  const pr = schema.paidReading;
  const [r] = await db
    .select({ status: pr.status, kind: pr.kind, pickedBy: pr.pickedBy, tarotDone: sql<boolean>`coalesce((select status = 'complete' from draw_session where id = ${pr.drawSessionId}), false)` })
    .from(pr)
    .where(and(eq(pr.id, readingId), eq(pr.userId, userId)));
  const g = r ? await paidGuidance(db, readingId) : null;
  if (!r || !g || g.source !== "sealed" || !g.order) throw new DrawError("not_found");
  if (r.status !== "picking") throw new DrawError("stage_done");
  if (!Number.isInteger(position) || position < 0 || position >= g.order.length) throw new DrawError("bad_positions");
  const readerPicks = r.kind === "reader" && r.pickedBy === "reader";
  const tarotDone = r.tarotDone === true;
  const ready = readerPicks || tarotDone;
  if (g.role === "both" && g.pick !== null) {
    // The second card of Both: the Advice card, once the tarot is done (or the reader draws it).
    const card = await pickAdvice(db, g, ready, position, now);
    return { card, ready: ready && card.role === "advice" };
  }
  // Before the tarot only as an AI Theme card (alone or the first of Both), or when the reader draws the tarot.
  if (!ready && !(r.kind === "ai" && (g.role === "theme" || g.role === "both"))) throw new DrawError("wrong_stage");
  if (g.pick === null) {
    const saved = rowsOf(await db.execute(sql`update guidance_card set pick = ${position}, picked_at = ${now.toISOString()}::timestamptz where id = ${g.id}::uuid and pick is null returning id`));
    if (!saved.length && (await paidGuidance(db, readingId))?.pick !== position) throw new DrawError("stage_done");
  } else if (g.pick !== position) throw new DrawError("stage_done");
  // Both is ready only once its Advice card is drawn too.
  return { card: { id: g.order[position]!, position, ...(g.role === "both" ? { role: "theme" as const } : {}) }, ready: ready && g.role !== "both" };
}

/** Draws a paid reading's guidance card at random (the person left it, spec §6.4 "Unpicked"). True if it drew one. */
export async function autoPickPaidGuidance(db: AnyDb, readingId: string, now: Date): Promise<boolean> {
  const r = new Uint32Array(2);
  crypto.getRandomValues(r);
  const done = rowsOf(
    await db.execute(sql`
      update guidance_card set
        pick = coalesce(pick, (${String(r[0]!)}::bigint % cardinality("order"))::smallint),
        picked_at = coalesce(picked_at, ${now.toISOString()}::timestamptz),
        -- Both: the Advice card is another place in the same shuffle, never the Theme card's.
        advice_pick = case when role = 'both' then coalesce(advice_pick, ((coalesce(pick, (${String(r[0]!)}::bigint % cardinality("order"))::smallint) + 1 + (${String(r[1]!)}::bigint % (cardinality("order") - 1))) % cardinality("order"))::smallint) end,
        advice_picked_at = case when role = 'both' then coalesce(advice_picked_at, ${now.toISOString()}::timestamptz) end,
        auto_picked = true
      where paid_reading_id = ${readingId}::uuid and source = 'sealed' and (pick is null or (role = 'both' and advice_pick is null)) returning id`)
  );
  return done.length > 0;
}

/** True while a paid AI reading's Theme guidance card (alone or the first of Both) is still to draw: its tarot waits for it. */
export async function themeFirst(db: AnyDb, readingId: string): Promise<boolean> {
  return rowsOf(await db.execute(sql`select 1 from guidance_card where paid_reading_id = ${readingId}::uuid and role in ('theme', 'both') and pick is null`)).length > 0;
}
