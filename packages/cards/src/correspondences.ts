import { getCard } from "./index";
import type { Element } from "./types";

/**
 * Traditional correspondences for "Card details" (professional reader plan, Part 4, board 6): the Golden Dawn signs
 * and planets, with the modern outer planets for The Fool, The Hanged Man and Judgement; the decans for the numbered
 * Minors; the courts as an element of their suit. Shown as tradition, never as fact.
 */
export type Planet = "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune" | "pluto";
export type Sign = "aries" | "taurus" | "gemini" | "cancer" | "leo" | "virgo" | "libra" | "scorpio" | "sagittarius" | "capricorn" | "aquarius" | "pisces";
export type Court = "page" | "knight" | "queen" | "king";

export interface Correspondence {
  element: Element;
  /** The card's number and its single-digit root (Majors 0–21, pips 1–10); null for courts and unnumbered extras. */
  number: { value: number; root: number } | null;
  /** A planet, a sign, or a planet in a sign (a pip's decan); null for Aces, courts and the extras. */
  astrology: { planet?: Planet; sign?: Sign } | null;
  /** A court card's rank and the element it brings to its suit: the Knight of Cups is Fire of Water. */
  court: { rank: Court; element: Element } | null;
}

const MAJORS: Record<number, { planet?: Planet; sign?: Sign }> = {
  0: { planet: "uranus" }, 1: { planet: "mercury" }, 2: { planet: "moon" }, 3: { planet: "venus" }, 4: { sign: "aries" },
  5: { sign: "taurus" }, 6: { sign: "gemini" }, 7: { sign: "cancer" }, 8: { sign: "leo" }, 9: { sign: "virgo" },
  10: { planet: "jupiter" }, 11: { sign: "libra" }, 12: { planet: "neptune" }, 13: { sign: "scorpio" }, 14: { sign: "sagittarius" },
  15: { sign: "capricorn" }, 16: { planet: "mars" }, 17: { sign: "aquarius" }, 18: { sign: "pisces" }, 19: { planet: "sun" },
  20: { planet: "pluto" }, 21: { planet: "saturn" }
};

/** The decans of the Twos to Tens, in order: [planet, sign] for 2…10. */
const DECANS: Record<"wands" | "cups" | "swords" | "pentacles", [Planet, Sign][]> = {
  wands: [["mars", "aries"], ["sun", "aries"], ["venus", "aries"], ["saturn", "leo"], ["jupiter", "leo"], ["mars", "leo"], ["mercury", "sagittarius"], ["moon", "sagittarius"], ["saturn", "sagittarius"]],
  cups: [["venus", "cancer"], ["mercury", "cancer"], ["moon", "cancer"], ["mars", "scorpio"], ["sun", "scorpio"], ["venus", "scorpio"], ["saturn", "pisces"], ["jupiter", "pisces"], ["mars", "pisces"]],
  swords: [["moon", "libra"], ["saturn", "libra"], ["jupiter", "libra"], ["venus", "aquarius"], ["mercury", "aquarius"], ["moon", "aquarius"], ["jupiter", "gemini"], ["mars", "gemini"], ["sun", "gemini"]],
  pentacles: [["jupiter", "capricorn"], ["mars", "capricorn"], ["sun", "capricorn"], ["mercury", "taurus"], ["moon", "taurus"], ["saturn", "taurus"], ["sun", "virgo"], ["venus", "virgo"], ["mercury", "virgo"]]
};

const COURTS: Record<Court, Element> = { page: "earth", knight: "fire", queen: "water", king: "air" };
const RANKS: Court[] = ["page", "knight", "queen", "king"];

/** 19 → 10 → 1; 0 stays 0. */
export const rootOf = (n: number): number => (n <= 9 ? n : rootOf(String(n).split("").reduce((a, d) => a + Number(d), 0)));

export function correspondence(cardId: string): Correspondence {
  const card = getCard(cardId);
  if (card.arcana === "major") {
    const known = card.number <= 21;
    return { element: card.element, number: known ? { value: card.number, root: rootOf(card.number) } : null, astrology: known ? MAJORS[card.number]! : null, court: null };
  }
  if (card.number > 10) return { element: card.element, number: null, astrology: null, court: { rank: RANKS[card.number - 11]!, element: COURTS[RANKS[card.number - 11]!] } };
  const decan = card.number >= 2 ? DECANS[card.suit!][card.number - 2]! : null;
  return { element: card.element, number: { value: card.number, root: rootOf(card.number) }, astrology: decan ? { planet: decan[0], sign: decan[1] } : null, court: null };
}
