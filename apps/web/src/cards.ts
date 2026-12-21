import { kindOf, seasonName } from "@/lib/season";
import { cardName, isOracleCard, oracleName, type CardDeck } from "@astro/cards";
import type { T } from "@astro/copy";

/** "The Star · Ten of Cups, reversed", or "星星 · 圣杯十（逆位）": a reading's cards in the page's language. */
export function drawnNames(item: { cardNames: string[]; cards?: { id: string; reversed: boolean }[] }, t: T): string {
  // Typed cards from the person's own oracle deck have names only (no ids): shown as written.
  if (t.locale !== "zh" || !item.cards?.length) return item.cardNames.join(" · ");
  return item.cards.map((c) => isOracleCard(c.id) ? oracleName(c.id, "zh") : `${cardName(c.id, "zh")}${c.reversed ? `（${t("app.log.reversed")}）` : ""}`).join(" · ");
}

/** A Journal item's spread name: one card, three pairs, an oracle reading, or a seasonal spread's own name. */
export function spreadLabel(item: { spread: "one" | "three" | "season" | "oracle_one" | "oracle_three" | "oracle_own" | "sao" | "mbs" | "paths" | "celtic"; season?: { key: string } }, t: T): string {
  if (item.spread === "season") return seasonName(kindOf(item.season?.key), t);
  if (item.spread === "sao" || item.spread === "mbs" || item.spread === "paths" || item.spread === "celtic") return t(`app.spreads.${item.spread}_title`);
  if (item.spread === "oracle_one" || item.spread === "oracle_three" || item.spread === "oracle_own") return t(`app.journal.${item.spread}`);
  return item.spread === "one" ? t("app.journal.one") : t("app.journal.three");
}

/**
 * The deck Today names beside today's card: once today's draw has started (or is done), its own deck, which never
 * changes; before that, the deck the next draw uses. A change of deck counts from the next draw (spec §8.2).
 */
export const todayDeck = (one: { deck?: CardDeck } | null, next: CardDeck | undefined): CardDeck | undefined => one?.deck ?? next;
