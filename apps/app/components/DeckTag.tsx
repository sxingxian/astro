"use client";

import type { CardDeck } from "@astro/cards";
import { useT } from "./CopyProvider";

/** "Your Medieval Feathers deck" under a reading's cards and on its Journal entry; nothing for Astro's deck. */
export function DeckTag({ deck, className = "" }: { deck: CardDeck | undefined; className?: string }) {
  const t = useT();
  if (deck !== "medieval_feathers") return null;
  return (
    <span className={`inline-flex min-h-[26px] items-center gap-1.5 self-start rounded-full border border-accent/25 px-2.5 text-xs text-haze ${className}`}>
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 3c-6 1-10 6-11 13l-2 5M6 16c3 0 7-2 9-6M9 11c2 0 4-1 5-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      {t("app.deck.tag")}
    </span>
  );
}
