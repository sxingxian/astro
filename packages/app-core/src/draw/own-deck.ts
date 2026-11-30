import { allCards, majors, minors } from "@astro/cards";
import { createSalt, fingerprintOf, type Orientation } from "@astro/draw";
import type { Stage } from "./service";

/** Cards drawn from a physical deck, in reading order. Three pairs: Major, its Minor clarifier, ×3. */
export interface OwnDeckCards {
  positions: { card: string; reversed: boolean }[];
}

const MAJORS = new Set(majors.map((c) => c.id));
const MINORS = new Set(minors.map((c) => c.id));
const ALL = new Set(allCards.map((c) => c.id));

/** The decks those cards make, or null if they can't have come from one deck in this spread. */
export function ownDecks(spread: "one" | "three", cards: OwnDeckCards): { stage: Stage; order: string[]; orientations: Orientation[] }[] | null {
  const list = Array.isArray(cards?.positions) ? cards.positions : [];
  const ids = list.map((p) => (p && typeof p.card === "string" ? p.card : ""));
  if (list.some((p) => typeof p?.reversed !== "boolean") || new Set(ids).size !== ids.length || !ids.every((id) => ALL.has(id))) return null;
  const turn = (i: number): Orientation => (list[i]!.reversed ? "reversed" : "upright");
  if (spread === "one") return list.length === 1 ? [{ stage: "single", order: ids, orientations: [turn(0)] }] : null;
  if (list.length !== 6) return null;
  const major = [0, 2, 4];
  const minor = [1, 3, 5];
  if (!major.every((i) => MAJORS.has(ids[i]!)) || !minor.every((i) => MINORS.has(ids[i]!))) return null;
  return [
    { stage: "majors", order: major.map((i) => ids[i]!), orientations: major.map(turn) },
    { stage: "minors", order: minor.map((i) => ids[i]!), orientations: minor.map(turn) }
  ];
}

/**
 * The rows `draw_deck` stores for an own-deck draw: only the drawn cards, every one picked. The salt and fingerprint
 * keep the shape every draw has; Astro never offers them as a check, since nobody can verify a physical shuffle.
 */
export async function sealedOwnDecks(spread: "one" | "three", cards: OwnDeckCards) {
  const plan = ownDecks(spread, cards);
  if (!plan) return null;
  return Promise.all(
    plan.map(async (d) => {
      const salt = createSalt();
      return { ...d, salt, fingerprint: await fingerprintOf(d.order, d.orientations, salt), picks: d.order.map((_, i) => i) };
    })
  );
}
