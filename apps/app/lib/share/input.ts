import { cardName, oracleName } from "@astro/cards";
import type { Locale } from "@astro/copy";
import type { Reading } from "@astro/app-core/draw/service";
import type { ShareInput } from "./layout";

type Positions = ShareInput["positions"];


/**
 * The drawn cards in share order: one card, Past, Present and Future each with its Major and Minor, or a seasonal
 * spread's cards, one per position. `names`: the positions' names; `locale`: the card names' language (the page's).
 */
export function sharePositions(reading: Pick<Reading, "spread" | "decks">, names: readonly string[], locale: Locale = "en"): Positions {
  // Oracle readings: Astro Oracle's dark faces, upright; Oracle three's positions are `names` (Keep, Release, Embrace).
  if (reading.spread === "oracle_one" || reading.spread === "oracle_three") {
    const three = reading.spread === "oracle_three";
    return (reading.decks[0]?.cards ?? []).map((c, i) => ({ name: three ? (names[i] ?? null) : null, cards: [{ name: oracleName(c.cardId, locale), reversed: false, dark: true }] }));
  }
  const named = (c: { cardId: string; orientation: string }) => ({ name: cardName(c.cardId, locale), reversed: c.orientation === "reversed" });
  if (reading.spread === "season" || reading.spread === "sao" || reading.spread === "mbs" || reading.spread === "paths") return (reading.decks[0]?.cards ?? []).map((c, i) => ({ name: names[i] ?? null, cards: [named(c)] }));
  if (reading.spread === "one") {
    const c = reading.decks[0]?.cards[0];
    return c ? [{ name: null, cards: [named(c)] }] : [];
  }
  const majors = reading.decks.find((d) => d.stage === "majors")?.cards ?? [];
  const minors = reading.decks.find((d) => d.stage === "minors")?.cards ?? [];
  return names.flatMap((name, i) => (majors[i] && minors[i] ? [{ name, cards: [named(majors[i]!), named(minors[i]!)] }] : []));
}
