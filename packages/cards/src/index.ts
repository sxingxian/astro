import { majors } from "./majors";
import { minors } from "./minors";
import type { Card } from "./types";
import { zhCards } from "./zh";

export type { Arcana, Card, Element, Suit } from "./types";
export { majors, minors };

export const allCards: readonly Card[] = [...majors, ...minors];

const byId = new Map(allCards.map((card) => [card.id, card]));

export class UnknownCardError extends Error {
  constructor(id: string) {
    super(`Unknown card id: ${id}`);
    this.name = "UnknownCardError";
  }
}

export function getCard(id: string): Card {
  const card = byId.get(id);
  if (!card) throw new UnknownCardError(id);
  return card;
}

/** A card's name in a language: "The Star", or "星星" in Chinese. */
export function cardName(id: string, locale: "en" | "zh" = "en"): string {
  return (locale === "zh" ? zhCards[id]?.name : undefined) ?? getCard(id).name;
}

/** A card's three keywords in a language. */
export function cardKeywords(id: string, locale: "en" | "zh" = "en"): readonly [string, string, string] {
  return (locale === "zh" ? zhCards[id]?.keywords : undefined) ?? getCard(id).keywords;
}

/** A card with its name and keywords in a language, for screens that show the whole card. */
export const cardIn = (id: string, locale: "en" | "zh" = "en"): Card => {
  const card = getCard(id);
  return locale === "zh" ? { ...card, name: cardName(id, "zh"), keywords: [...cardKeywords(id, "zh")] as [string, string, string] } : card;
};
