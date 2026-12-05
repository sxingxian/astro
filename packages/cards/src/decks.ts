import { majors } from "./majors";
import { minors } from "./minors";
import type { Card } from "./types";

/**
 * Physical decks Astro can log draws from. "astro" is Astro's own 78-card deck; "medieval_feathers" is a Tarot de
 * Marseille deck of 80: Astro's 78 (same card ids, so a card means the same thing in both) plus two extra trumps.
 * Titles shown on its cards live in the editable copy (`mfTitleKey`); numbers are fixed here.
 */
export const DECKS = ["astro", "medieval_feathers"] as const;
export type DeckId = (typeof DECKS)[number];
export const isDeck = (x: unknown): x is DeckId => (DECKS as readonly unknown[]).includes(x);

/** The two cards only the Medieval Feathers deck has. They count as trumps (arcana "major") but sit outside `majors`. */
export const deckExtras: readonly Card[] = [
  { id: "la-foundre", name: "La Foundre", arcana: "major", suit: null, number: 22, numeral: "", element: "fire", keywords: ["Insight", "Release", "Sudden change"] },
  { id: "le-consultant", name: "Le Consultant", arcana: "major", suit: null, number: 23, numeral: "", element: "air", keywords: ["Self", "Agency", "Presence"] }
];

const MF_CARDS: readonly Card[] = [...majors, ...minors, ...deckExtras];
const MF_IDS = new Set(MF_CARDS.map((c) => c.id));
const ASTRO_IDS = new Set([...majors, ...minors].map((c) => c.id));

/** Every card a deck holds, trumps first. */
export const deckCards = (deck: DeckId): readonly Card[] => (deck === "medieval_feathers" ? MF_CARDS : [...majors, ...minors]);
export const inDeck = (deck: DeckId, id: string): boolean => (deck === "medieval_feathers" ? MF_IDS : ASTRO_IDS).has(id);

// Marseille order: Justice is VIII and Strength XI; additive numerals (IIII, VIIII); Le Mat and the extras unnumbered.
const MF_MAJOR_NUMERALS = ["", "I", "II", "III", "IIII", "V", "VI", "VII", "XI", "VIIII", "X", "VIII", "XII", "XIII", "XIIII", "XV", "XVI", "XVII", "XVIII", "XVIIII", "XX", "XXI"];
const PIPS = ["I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "VIIII", "X"];

/** The number printed on a card of this deck (Astro's own numeral for the Astro deck); "" when it has none. */
export function deckNumeral(deck: DeckId, card: Card): string {
  if (deck !== "medieval_feathers") return card.numeral;
  if (card.arcana === "minor") return PIPS[card.number - 1] ?? "";
  return MF_MAJOR_NUMERALS[card.number] ?? "";
}

/** The copy key holding a Medieval Feathers card's title. XIII is untitled on Marseille cards, so `death` has none. */
export const mfHasTitle = (id: string) => id !== "death";
/** The copy key holding a Medieval Feathers card's title. */
export const mfTitleKey = (id: string) => `app.deck.mf.${id.replaceAll("-", "_")}` as const;
