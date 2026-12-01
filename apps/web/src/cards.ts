import { kindOf, seasonName } from "@/lib/season";
import { cardName } from "@astro/cards";
import type { T } from "@astro/copy";

/** "The Star · Ten of Cups, reversed", or "星星 · 圣杯十（逆位）": a reading's cards in the page's language. */
export function drawnNames(item: { cardNames: string[]; cards?: { id: string; reversed: boolean }[] }, t: T): string {
  if (t.locale !== "zh" || !item.cards) return item.cardNames.join(" · ");
  return item.cards.map((c) => `${cardName(c.id, "zh")}${c.reversed ? `（${t("app.log.reversed")}）` : ""}`).join(" · ");
}

/** A Journal item's spread name: one card, three pairs, or a seasonal spread's own name. */
export function spreadLabel(item: { spread: "one" | "three" | "season"; season?: { key: string } }, t: T): string {
  if (item.spread === "season") return seasonName(kindOf(item.season?.key), t);
  return item.spread === "one" ? t("app.journal.one") : t("app.journal.three");
}
