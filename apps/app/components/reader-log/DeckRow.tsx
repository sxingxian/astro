"use client";

import { DECKS, type DeckId } from "@astro/cards";
import { useT } from "../CopyProvider";

/** "Deck: Astro deck | Medieval Feathers" at the top of every log form (board F2), the same on each. */
export function DeckRow({ value, onChange }: { value: DeckId; onChange: (deck: DeckId) => void }) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5">
      <span id="deck-row" className="eyebrow">{t("app.deck.row")}</span>
      <div role="radiogroup" aria-labelledby="deck-row" className="flex gap-1 rounded-full border border-accent/20 bg-ink p-1 lg:max-w-sm">
        {DECKS.map((d) => (
          <button key={d} type="button" role="radio" aria-checked={value === d} onClick={() => onChange(d)} className={`min-h-11 flex-1 rounded-full text-sm font-medium ${value === d ? "bg-[#16203A] text-moon" : "text-haze"}`}>
            {t(d === "astro" ? "app.deck.astro" : "app.deck.medieval_feathers")}
          </button>
        ))}
      </div>
    </div>
  );
}
