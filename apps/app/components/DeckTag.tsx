"use client";

import type { AppKey } from "@astro/copy";
import type { CardDeck } from "@astro/cards";
import { useT } from "./CopyProvider";

/** The tag's wording for a deck: "Your Medieval Feathers deck", "Astro Marseille", or none for Astro's deck. */
export function deckTagKey(deck: CardDeck | undefined): AppKey | null {
  return deck === "medieval_feathers" ? "app.deck.tag" : deck === "astro_marseille" ? "app.deck.am.name" : null;
}

/**
 * Names the deck a reading came from, under its cards, on Today and in its Journal entry: a quill for the person's
 * own Medieval Feathers deck, a card for Astro Marseille. Nothing for Astro's deck. `label` replaces the deck's name
 * (Verify adds the card count).
 */
export function DeckTag({ deck, label, className = "" }: { deck: CardDeck | undefined; label?: string; className?: string }) {
  const t = useT();
  const key = deckTagKey(deck);
  if (!key) return null;
  return (
    <span className={`inline-flex min-h-[26px] items-center gap-1.5 self-start rounded-full border border-accent/25 px-2.5 text-xs text-haze ${className}`}>
      {deck === "medieval_feathers" ? (
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3c-6 1-10 6-11 13l-2 5M6 16c3 0 7-2 9-6M9 11c2 0 4-1 5-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="3" width="12" height="18" rx="2" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="12" cy="12" r="2" fill="currentColor" /></svg>
      )}
      {label ?? t(key)}
    </span>
  );
}
