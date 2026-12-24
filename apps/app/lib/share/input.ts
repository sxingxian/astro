import { cardName, getCard, oracleName } from "@astro/cards";
import type { AppKey, Locale } from "@astro/copy";
import type { Reading } from "@astro/app-core/draw/service";
import { deckFace } from "../deck";
import type { ShareCard, ShareInput } from "./layout";

type Positions = ShareInput["positions"];
type Tr = ((key: AppKey) => string) & { locale?: Locale };

/**
 * The drawn cards in share order: one card, Past, Present and Future each with its Major and Minor, or a spread's
 * cards, one per position. Each is the card as its own deck prints it (Astro Marseille's titles, numbers and drawings).
 * `names`: the positions' names.
 */
export function sharePositions(reading: Pick<Reading, "spread" | "decks" | "deck">, names: readonly string[], t: Tr): Positions {
  const locale = t.locale ?? "en";
  // Oracle readings: Astro Oracle's dark faces, upright; Oracle three's positions are `names` (Keep, Release, Embrace).
  if (reading.spread === "oracle_one" || reading.spread === "oracle_three") {
    const three = reading.spread === "oracle_three";
    return (reading.decks[0]?.cards ?? []).map((c, i) => ({ name: three ? (names[i] ?? null) : null, cards: [{ id: c.cardId, deck: "oracle", name: oracleName(c.cardId, locale), reversed: false }] }));
  }
  const face = (c: { cardId: string; orientation: string }): ShareCard => {
    const printed = deckFace(t, reading.deck, c.cardId);
    const name = cardName(c.cardId, locale);
    const title = printed?.title && printed.title !== name ? printed.title : null;
    return {
      id: c.cardId,
      deck: reading.deck === "astro_marseille" ? "marseille" : printed ? "feathers" : "astro",
      numeral: printed?.numeral ?? getCard(c.cardId).numeral,
      name: title ?? name,
      ...(title ? { sub: name } : {}),
      reversed: c.orientation === "reversed"
    };
  };
  const cards = reading.decks[0]?.cards ?? [];
  if (reading.spread === "season" || reading.spread === "sao" || reading.spread === "mbs" || reading.spread === "paths") return cards.map((c, i) => ({ name: names[i] ?? null, cards: [face(c)] }));
  const majors = reading.decks.find((d) => d.stage === "majors")?.cards ?? [];
  const minors = reading.decks.find((d) => d.stage === "minors")?.cards ?? [];
  // One card, or the Celtic Cross's ten from one deck.
  if (!majors.length) return cards.map((c) => ({ name: null, cards: [face(c)] }));
  return names.flatMap((name, i) => (majors[i] && minors[i] ? [{ name, cards: [face(majors[i]!), face(minors[i]!)] }] : []));
}
