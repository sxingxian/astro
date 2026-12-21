import { getCard, UnknownCardError } from "@astro/cards";
import { getMeaning } from "../index";
import type { Meaning } from "../types";
import { cups1 } from "./cups-1";
import { cups2 } from "./cups-2";
import { extras } from "./extras";
import { majors1 } from "./majors-1";
import { majors2 } from "./majors-2";
import { majors3 } from "./majors-3";
import { majors4 } from "./majors-4";
import { pentacles1 } from "./pentacles-1";
import { pentacles2 } from "./pentacles-2";
import { swords1 } from "./swords-1";
import { swords2 } from "./swords-2";
import { wands1 } from "./wands-1";
import { wands2 } from "./wands-2";
import { REFLECT_ZH } from "./reflect";

/**
 * Card meanings in Simplified Chinese: a separate entry (`@astro/meanings/zh`) so English pages never load them.
 * Same fields and paragraph counts as the English; a test checks both.
 */
export const zhMeanings: readonly Meaning[] = [...majors1, ...majors2, ...majors3, ...majors4, ...wands1, ...wands2, ...cups1, ...cups2, ...swords1, ...swords2, ...pentacles1, ...pentacles2, ...extras].map((m) => ({ ...m, reflect: REFLECT_ZH[m.cardId] }));

const byId = new Map(zhMeanings.map((m) => [m.cardId, m]));

/** A card's meaning in a language. */
export function meaningIn(cardId: string, locale: "en" | "zh"): Meaning {
  if (locale === "en") return getMeaning(cardId);
  getCard(cardId);
  const m = byId.get(cardId);
  if (!m) throw new UnknownCardError(cardId);
  return m;
}
export { REFLECT_ZH } from "./reflect";
