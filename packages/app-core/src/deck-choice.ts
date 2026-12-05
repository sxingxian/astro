import { isDrawDeck, type DrawDeckId } from "@astro/cards";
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
