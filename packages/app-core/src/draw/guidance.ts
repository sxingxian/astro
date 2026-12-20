import { ORACLE_IDS, type GuidanceRole, type GuidanceSeal } from "@astro/cards";
import { rowsOf, sql, type AnyDb } from "@astro/db";
import { createDeck, type Orientation } from "@astro/draw";
import { DrawError } from "./errors";

/**
 * The guidance card (spec 2026-12-09): one Astro Oracle card beside the tarot, sealed like a tarot deck (always
 * upright) or typed from the person's own oracle deck. Theme cards are picked before the tarot, Advice cards after.
 * Both (spec 2026-12-20 §6): a Theme card and then an Advice card from the one sealed shuffle (`pick`, `advice_pick`).
 */

/** A guidance_card row as `to_jsonb`/`to_json` return it. */
export interface GuidanceJson {
  id: string;
  session_id: string | null;
  paid_reading_id: string | null;
  role: GuidanceSeal | null;
  source: "sealed" | "own_deck";
  order: string[] | null;
  salt: string | null;
  fingerprint: string | null;
  pick: number | null;
  deck_name: string | null;
  card_name: string | null;
  message: string | null;
  picked_at: string | null;
  advice_pick?: number | null;
  advice_picked_at?: string | null;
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
  /** Both: this view is the Theme card and `then` the Advice card, from the same shuffle. */
  then?: GuidanceView;
}

export function guidanceView(g: GuidanceJson | null | undefined): GuidanceView | null {
  if (!g) return null;
  if (g.source === "own_deck") {
    return { role: g.role as GuidanceRole | null, source: "own_deck", size: 0, fingerprint: null, picked: true, card: null, typed: { deckName: g.deck_name, cardName: g.card_name ?? "", message: g.message }, reveal: null };
  }
  const picked = g.pick !== null && g.pick !== undefined;
  const order = g.order ?? [];
  if (g.role === "both") {
    // One shuffle, two picks: its order is revealed only once both cards are drawn, so the second can't be chosen by name.
    const advicePicked = g.advice_pick !== null && g.advice_pick !== undefined;
    const reveal = picked && advicePicked && g.salt ? { order, salt: g.salt } : null;
    const base = { source: "sealed" as const, size: order.length, fingerprint: g.fingerprint, typed: null, reveal, ...(g.auto_picked ? { drawnForYou: true } : {}) };
    return {
      ...base,
      role: "theme",
      picked,
      card: picked ? { id: order[g.pick!]!, position: g.pick! } : null,
      then: { ...base, role: "advice", picked: advicePicked, card: advicePicked ? { id: order[g.advice_pick!]!, position: g.advice_pick! } : null }
    };
  }
  return {
    role: g.role as GuidanceRole | null,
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
export async function sealGuidance(role: GuidanceSeal): Promise<{ role: GuidanceSeal; order: string[]; salt: string; fingerprint: string }> {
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
 * the same card; a different one after it is set is refused. Both: the first pick is the Theme card, the next one
 * (after the tarot, at another place) the Advice card.
 */
export async function pickGuidanceCard(
  db: AnyDb,
  session: { id: string; status: string; guidance: GuidanceJson | null },
  position: number,
  now: Date
): Promise<{ id: string; position: number; role?: GuidanceRole }> {
  const g = session.guidance;
  if (!g || g.source !== "sealed" || !g.order) throw new DrawError("not_found");
  if (!Number.isInteger(position) || position < 0 || position >= g.order.length) throw new DrawError("bad_positions");
  if (g.role === "both" && g.pick !== null) return pickAdvice(db, g, session.status === "complete", position, now);
  if (g.role === "advice" && session.status !== "complete") throw new DrawError("wrong_stage");
  const out = { id: g.order[position]!, position, ...(g.role === "both" ? { role: "theme" as const } : {}) };
  if (g.pick === null) {
    const [saved] = rowsOf<{ pick: number }>(await db.execute(sql`update guidance_card set pick = ${position}, picked_at = ${now.toISOString()}::timestamptz where id = ${g.id}::uuid and pick is null returning pick`));
    if (saved) return out;
    const [again] = rowsOf<{ pick: number }>(await db.execute(sql`select pick from guidance_card where id = ${g.id}::uuid`));
    if (again?.pick !== position) throw new DrawError("stage_done");
    return out;
  }
  if (g.pick !== position) throw new DrawError("stage_done");
  return out;
}

/**
 * Both: the Advice card, the second pick from the same shuffle, once the tarot is done (`ready`). Repeating the Theme
 * card's pick returns it (a retry); the same place twice is refused; a pick once both are set must match the Advice card.
 */
export async function pickAdvice(db: AnyDb, g: GuidanceJson, ready: boolean, position: number, now: Date): Promise<{ id: string; position: number; role: GuidanceRole }> {
  const order = g.order!;
  if (position === g.pick) return { id: order[position]!, position, role: "theme" };
  if (g.advice_pick === null || g.advice_pick === undefined) {
    if (!ready) throw new DrawError("wrong_stage");
    const [saved] = rowsOf<{ p: number }>(
      await db.execute(sql`update guidance_card set advice_pick = ${position}, advice_picked_at = ${now.toISOString()}::timestamptz where id = ${g.id}::uuid and advice_pick is null and pick is not null and pick <> ${position} returning advice_pick as p`)
    );
    if (saved) return { id: order[position]!, position, role: "advice" };
    const [again] = rowsOf<{ p: number | null }>(await db.execute(sql`select advice_pick as p from guidance_card where id = ${g.id}::uuid`));
    if (again?.p !== position) throw new DrawError("stage_done");
    return { id: order[position]!, position, role: "advice" };
  }
  if (g.advice_pick !== position) throw new DrawError("stage_done");
  return { id: order[position]!, position, role: "advice" };
}
