import { isMarseille, type CardDeck } from "@astro/cards";
import { applyOverrides, getMeaning, type Meaning } from "@astro/meanings";
import { useMemo } from "react";
import { chineseMeanings } from "./chinese";
import { useMarseille } from "./marseille";
import { useSession } from "./session";

type MeaningOf = (cardId: string) => Meaning;

/**
 * The meanings a deck's cards read with: Astro Marseille's own set (overrides "marseille.<cardId>.<field>") for the
 * Marseille decks, so logged Medieval Feathers draws read it too (spec §8.4); Astro's set otherwise. Until the
 * Marseille set has loaded (`marseille` null) Astro's stands in; pages wait for `useMarseille` before they render.
 */
export function meaningFor(deck: CardDeck | undefined, overrides: Readonly<Record<string, string>>, astro: MeaningOf, marseille: MeaningOf | null): MeaningOf {
  if (deck && isMarseille(deck) && marseille) return (cardId) => applyOverrides(marseille(cardId), overrides, "marseille.");
  return (cardId) => applyOverrides(astro(cardId), overrides);
}

/**
 * Card meanings for a reading's deck, in the page's language with the owner's published wording on top. Kept out of
 * the session so the 78 English meanings load only with the screens that show them (reading, check-in), not on every
 * first visit; the Marseille set loads only for a Marseille reading.
 */
export function useMeaning(deck?: CardDeck): MeaningOf {
  const { wording, locale } = useSession();
  const marseille = useMarseille(deck !== undefined && isMarseille(deck))?.meaning ?? null;
  return useMemo(() => {
    const zh = locale === "zh" ? chineseMeanings() : null;
    return meaningFor(deck, wording.meanings, zh ? (cardId) => zh.meaningIn(cardId, "zh") : getMeaning, marseille);
  }, [deck, wording.meanings, locale, marseille]);
}
