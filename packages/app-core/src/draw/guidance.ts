import { ORACLE_IDS, type GuidanceRole } from "@astro/cards";
import { rowsOf, sql, type AnyDb } from "@astro/db";
import { createDeck, type Orientation } from "@astro/draw";
import { DrawError } from "./errors";

/**
 * The guidance card (spec 2026-12-09): one Astro Oracle card beside the tarot, sealed like a tarot deck (always
 * upright) or typed from the person's own oracle deck. Theme cards are picked before the tarot, Advice cards after.
 */

/** A guidance_card row as `to_jsonb`/`to_json` return it. */
export interface GuidanceJson {
  id: string;
  session_id: string | null;
  paid_reading_id: string | null;
  role: GuidanceRole | null;
  source: "sealed" | "own_deck";
  order: string[] | null;
  salt: string | null;
  fingerprint: string | null;
  pick: number | null;
  deck_name: string | null;
  card_name: string | null;
  message: string | null;
  picked_at: string | null;
  auto_picked?: boolean;
}

/** What the reading's owner sees of its guidance card. The shuffle is revealed only once the card is picked. */
export interface GuidanceView {
  role: GuidanceRole | null;
  source: "sealed" | "own_deck";
  /** Sealed: 52; typed: 0. */
  size: number;
  fingerprint: string | null;
  picked: boolean;
  /** Sealed, once picked: the card and its place. */
  card: { id: string; position: number } | null;
  /** Typed from the person's own oracle deck: their words, shown as text only. */
  typed: { deckName: string | null; cardName: string; message: string | null } | null;
  /** Sealed, once picked: what "Check this shuffle" needs (every oracle card is upright). */
  reveal: { order: string[]; salt: string } | null;
  /** A paid reading's card Astro drew at random because the person left it. */
  drawnForYou?: boolean;
}

export function guidanceView(g: GuidanceJson | null | undefined): GuidanceView | null {
  if (!g) return null;
  if (g.source === "own_deck") {
    return { role: g.role, source: "own_deck", size: 0, fingerprint: null, picked: true, card: null, typed: { deckName: g.deck_name, cardName: g.card_name ?? "", message: g.message }, reveal: null };
  }
  const picked = g.pick !== null && g.pick !== undefined;
  const order = g.order ?? [];
  return {
    role: g.role,
    source: "sealed",
    size: order.length,
    fingerprint: g.fingerprint,
    picked,
    card: picked ? { id: order[g.pick!]!, position: g.pick! } : null,
    typed: null,
    reveal: picked && g.salt ? { order, salt: g.salt } : null,
    ...(g.auto_picked ? { drawnForYou: true } : {})
  };
}

/** A fresh sealed shuffle of the 52 oracle cards, ready for `start_draw`'s p_guidance (oracle cards are never reversed). */
export async function sealGuidance(role: GuidanceRole): Promise<{ role: GuidanceRole; order: string[]; salt: string; fingerprint: string }> {
  const deck = await createDeck(ORACLE_IDS, 0);
  return { role, order: deck.order, salt: deck.salt, fingerprint: deck.fingerprint };
}

/** All upright: the orientations a guidance shuffle was committed with, for verifying it. */
export const guidanceOrientations = (size: number): Orientation[] => Array.from({ length: size }, () => "upright" as const);

/** The guidance card of a draw, inside another query (one round trip), as JSON. */
// The outer column is written out in full: drizzle renders `schema.drawSession.id` as a bare "id", which inside this
// subquery would mean guidance_card's own id.
export const guidanceJsonSql = sql<GuidanceJson | null>`(select to_json(g) from guidance_card g where g.session_id = "draw_session"."id")`;

/**
 * Picks a draw's sealed guidance card at `position`, for a reading the caller has already found to be the actor's.
 * Theme: any time (the tarot waits for it). Advice: only once the tarot is complete. Repeating the same pick returns
 * the same card; a different one after it is set is refused.
 */
export async function pickGuidanceCard(
  db: AnyDb,
  session: { id: string; status: string; guidance: GuidanceJson | null },
  position: number,
  now: Date
): Promise<{ id: string; position: number }> {
  const g = session.guidance;
  if (!g || g.source !== "sealed" || !g.order) throw new DrawError("not_found");
  if (!Number.isInteger(position) || position < 0 || position >= g.order.length) throw new DrawError("bad_positions");
  if (g.role === "advice" && session.status !== "complete") throw new DrawError("wrong_stage");
  if (g.pick === null) {
    const [saved] = rowsOf<{ pick: number }>(await db.execute(sql`update guidance_card set pick = ${position}, picked_at = ${now.toISOString()}::timestamptz where id = ${g.id}::uuid and pick is null returning pick`));
    if (saved) return { id: g.order[position]!, position };
    const [again] = rowsOf<{ pick: number }>(await db.execute(sql`select pick from guidance_card where id = ${g.id}::uuid`));
    if (again?.pick !== position) throw new DrawError("stage_done");
    return { id: g.order[position]!, position };
  }
  if (g.pick !== position) throw new DrawError("stage_done");
  return { id: g.order[position]!, position };
}
