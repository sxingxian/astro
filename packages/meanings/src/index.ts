import { getCard, UnknownCardError } from "@astro/cards";
import { cups } from "./cups";
import { extras } from "./extras";
import { majors } from "./majors";
import { pentacles } from "./pentacles";
import { REFLECT } from "./reflect";
import { swords } from "./swords";
import type { Meaning } from "./types";
import { wands } from "./wands";

export type { Meaning, Side } from "./types";
export { applyOverrides, fieldText, MEANING_FIELDS, type MeaningField } from "./fields";

// The Medieval Feathers extras last: Astro's 78 come first wherever meanings are listed.
const modules: Meaning[] = [...majors, ...wands, ...cups, ...swords, ...pentacles, ...extras].map((m) => ({ ...m, reflect: REFLECT[m.cardId] }));

export const allMeanings: readonly Meaning[] = modules;

const byId = new Map(allMeanings.map((m) => [m.cardId, m]));

export function getMeaning(cardId: string): Meaning {
  getCard(cardId);
  const m = byId.get(cardId);
  if (!m) throw new UnknownCardError(cardId);
  return m;
}
export { pairText, type PairCard } from "./compose";
export { bond, ELEMENTS, readSpread, spreadFacts, type Bond, type SpreadCard, type SpreadNote, type SpreadReading } from "./spread";
export { REFLECT } from "./reflect";
