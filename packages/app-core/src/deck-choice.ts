import { GUIDANCE_SEALS, isDrawDeck, type DrawDeckId, type GuidanceSeal } from "@astro/cards";
import { eq, schema, sql, type AnyDb } from "@astro/db";
import { SETTINGS } from "@astro/server";

/**
 * The owner's Astro Marseille switch, read inside another query so it costs no extra round trip. On only for a stored
 * `true` (like `getSetting`, which also reads a JSON string "true" as true); a missing row is the setting's default.
 */
export const deckOfferedSql = sql<boolean>`coalesce((select value #>> '{}' = 'true' from app_setting where key = 'astro_marseille'), ${sql.raw(String(SETTINGS.astro_marseille.default))})`;

/** `deckOfferedSql`'s value as read back (a driver may return a boolean as text). */
export const isOffered = (v: unknown): boolean => v === true || v === "true" || v === "t";

/** The query behind `drawDeckFor`: the person's chosen deck and the switch, in one round trip, for batching. */
export function drawDeckQuery(db: AnyDb, userId: string) {
  return db.select({ deck: schema.user.deck, offered: deckOfferedSql }).from(schema.user).where(eq(schema.user.id, userId)).limit(1);
}

/** The deck from `drawDeckQuery`'s rows: the chosen one while the switch is on, otherwise Astro's. */
export function drawDeckShape(rows: { deck: string | null; offered: unknown }[]): DrawDeckId {
  const r = rows[0];
  return r && isOffered(r.offered) && isDrawDeck(r.deck) ? r.deck : "astro";
}

/**
 * The deck a person's next sealed draw is shuffled from: `astro` for guests and while the switch is off, otherwise
 * their `user.deck`. One query (none for guests). Read it when a draw starts; a started draw keeps its own deck.
 */
export async function drawDeckFor(db: AnyDb, userId: string | null): Promise<DrawDeckId> {
  if (!userId) return "astro";
  return drawDeckShape(await drawDeckQuery(db, userId));
}

/** The owner's guidance card switch, read inside another query like `deckOfferedSql`. */
export const guidanceOfferedSql = sql<boolean>`coalesce((select value #>> '{}' = 'true' from app_setting where key = 'guidance_cards'), ${sql.raw(String(SETTINGS.guidance_cards.default))})`;

/** The owner's Oracle readings switch (three ways, 20 Dec), read inside another query like `deckOfferedSql`. */
export const oracleOfferedSql = sql<boolean>`coalesce((select value #>> '{}' = 'true' from app_setting where key = 'oracle_readings'), ${sql.raw(String(SETTINGS.oracle_readings.default))})`;

export type ReadMode = "tarot" | "oracle" | "both";
export const READ_MODES: readonly ReadMode[] = ["tarot", "oracle", "both"];

/**
 * The way to read Today shows (spec 2026-12-20 §4): the stored one while it's offered, else the nearest one that is.
 * Tarot + Oracle needs guidance cards on; Oracle needs Oracle readings on.
 */
export function readModeOf(stored: string | null | undefined, guidanceOn: boolean, oracleOn: boolean): ReadMode {
  if (stored === "both" && guidanceOn) return "both";
  if (stored === "oracle" && oracleOn) return "oracle";
  return "tarot";
}

export interface DrawChoice {
  deck: DrawDeckId;
  /** The guidance card to seal with the next tarot draw: the person's role while they read Tarot + Oracle and the switch is on, else none. */
  guidance: GuidanceSeal | null;
}

/** The query behind `drawChoiceFor`: deck, guidance role and both switches, in one round trip. */
export function drawChoiceQuery(db: AnyDb, userId: string) {
  return db
    .select({ deck: schema.user.deck, offered: deckOfferedSql, guidanceRole: schema.user.guidanceRole, guidanceOffered: guidanceOfferedSql, readMode: schema.user.readMode, oracleOffered: oracleOfferedSql })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
}

export function drawChoiceShape(rows: { deck: string | null; offered: unknown; guidanceRole: string | null; guidanceOffered: unknown; readMode?: string | null }[]): DrawChoice {
  const r = rows[0];
  // Only Tarot + Oracle seals a guidance card; Tarot (and Oracle, whose readings never have one) seal none.
  const role = r && r.readMode === "both" && isOffered(r.guidanceOffered) && GUIDANCE_SEALS.includes(r.guidanceRole as GuidanceSeal) ? (r.guidanceRole as GuidanceSeal) : null;
  return { deck: drawDeckShape(rows), guidance: role };
}

/** What a person's next sealed draw uses: deck and guidance card. Guests: Astro's deck, no guidance card. One query. */
export async function drawChoiceFor(db: AnyDb, userId: string | null): Promise<DrawChoice> {
  if (!userId) return { deck: "astro", guidance: null };
  return drawChoiceShape(await drawChoiceQuery(db, userId));
}
