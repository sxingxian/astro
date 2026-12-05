"use client";

import { cardName, deckCards, deckExtras, type Card, type DeckId, type Suit } from "@astro/cards";
import { useEffect, useMemo, useRef, useState } from "react";
import { deckFace, searchCards } from "@/lib/deck";
import { useLocale, useT } from "../CopyProvider";

export type CardPick = { id: string; reversed: boolean };
type Tab = "major" | "extras" | Suit;
const TABS: Tab[] = ["major", "extras", "wands", "cups", "swords", "pentacles"];
const EXTRAS = new Set(deckExtras.map((c) => c.id));
const tabOf = (c: Card): Tab => (EXTRAS.has(c.id) ? "extras" : (c.suit ?? "major"));


/**
 * "Which card did you draw?" (mockup "P4 · Card chooser", board F3 for Medieval Feathers): search, suit tabs, upright
 * or reversed. A native modal dialog, so focus stays inside and Escape closes it. `only` limits the choice for
 * Major-then-Minor spreads (the Medieval Feathers extras count as Majors). `deck` is the physical deck in hand.
 */
export function CardChooser({ open, context, only, initial, taken, onChoose, onClose, deck = "astro" }: { open: boolean; context: string; only: "major" | "minor" | null; initial: CardPick | null; taken: ReadonlySet<string>; onChoose: (p: CardPick) => void; onClose: () => void; deck?: DeckId }) {
  const t = useT();
  const locale = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const firstTab: Tab = only === "minor" ? "wands" : "major";
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Tab>(firstTab);
  const [chosen, setChosen] = useState<string | null>(null);
  const [reversed, setReversed] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      const start = initial ? deckCards(deck).find((c) => c.id === initial.id) : undefined;
      setQuery("");
      setChosen(initial?.id ?? null);
      setReversed(initial?.reversed ?? false);
      setTab(start ? tabOf(start) : firstTab);
      d.showModal();
    } else if (!open && d.open) d.close();
  }, [open, initial, firstTab, deck]);

  const tabs = TABS.filter((s) => (s === "extras" && deck !== "medieval_feathers" ? false : only === "major" ? s === "major" || s === "extras" : only === "minor" ? s !== "major" && s !== "extras" : true));
  const cards = useMemo(() => (query.trim() ? searchCards(t, deck, query, only) : deckCards(deck).filter((c) => (!only || c.arcana === only) && tabOf(c) === tab)), [query, tab, only, deck, t]);

  return (
    <dialog ref={ref} aria-labelledby="cc-h" onClose={onClose} className="m-auto mb-0 w-full max-w-[560px] rounded-t-3xl border-t border-accent/30 bg-[#0D1322] p-0 text-moon backdrop:bg-night/70 sm:mb-auto sm:rounded-3xl sm:border">
      <div className="flex max-h-[86vh] flex-col gap-3.5 px-5 pb-6 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-muted">{context}</span>
            <h2 id="cc-h" className="m-0 font-display text-[26px] font-medium">{t("app.log.chooser_title")}</h2>
          </div>
          <button type="button" aria-label={t("app.log.close")} onClick={onClose} className="flex size-11 items-center justify-center rounded-xl text-haze">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
          </button>
        </div>
        <label className="sr-only" htmlFor="cc-search">{t("app.log.search")}</label>
        <input id="cc-search" className="input" type="search" autoComplete="off" placeholder={t("app.log.search_placeholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
        {query ? null : (
          <div role="tablist" aria-label={t("app.log.suits")} className="flex flex-none gap-2 overflow-x-auto pb-0.5">
            {tabs.map((s) => (
              <button key={s} type="button" role="tab" aria-selected={tab === s} onClick={() => setTab(s)} className={`min-h-10 flex-none rounded-full border px-3.5 text-sm ${tab === s ? "border-accent bg-accent font-semibold text-night" : "border-accent/30 text-haze"}`}>
                {t(`app.log.suit_${s}`)}
              </button>
            ))}
          </div>
        )}
        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2 overflow-y-auto">
          {cards.map((c) => {
            const used = taken.has(c.id);
            const face = deckFace(t, deck, c.id);
            return (
              <button key={c.id} type="button" aria-pressed={chosen === c.id} disabled={used} title={used ? t("app.log.taken") : undefined} onClick={() => setChosen(c.id)} className={`flex min-h-11 items-center gap-2.5 rounded-xl border px-2.5 text-left text-sm disabled:opacity-40 ${chosen === c.id ? "border-accent bg-nebula" : "border-accent/20 bg-ink"}`}>
                <span aria-hidden="true" className="flex h-7 w-[18px] flex-none items-center justify-center rounded-[3px] bg-moon font-mono text-[7px] text-[#7A5710]">{face?.numeral}</span>
                {face?.title ? (
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span>{face.title}</span>
                    <span className="text-xs text-muted">{cardName(c.id, locale)}</span>
                  </span>
                ) : (
                  cardName(c.id, locale)
                )}
              </button>
            );
          })}
          {cards.length === 0 ? <p className="col-span-2 m-0 text-sm text-muted">{t("app.log.no_match")}</p> : null}
        </div>
        <div role="radiogroup" aria-label={t("app.log.orientation")} className="flex flex-none gap-1 rounded-full border border-accent/20 bg-[#0A0E1A] p-1">
          {[false, true].map((r) => (
            <button key={String(r)} type="button" role="radio" aria-checked={reversed === r} onClick={() => setReversed(r)} className={`min-h-10 flex-1 rounded-full text-sm ${reversed === r ? "bg-accent font-semibold text-night" : "text-haze"}`}>
              {t(r ? "app.log.reversed_option" : "app.log.upright")}
            </button>
          ))}
        </div>
        <button type="button" className="btn-primary" disabled={!chosen} onClick={() => chosen && onChoose({ id: chosen, reversed })}>{t("app.log.use")}</button>
      </div>
    </dialog>
  );
}
