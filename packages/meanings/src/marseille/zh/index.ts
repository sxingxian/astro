import { UnknownCardError } from "@astro/cards";
import { REFLECT_ZH } from "../../zh/reflect";
import type { Meaning } from "../../types";
import { marseilleMeaning } from "../index";
import { cups } from "./cups";
import { extras } from "./extras";
import { majors } from "./majors";
import { pentacles } from "./pentacles";
import { swords } from "./swords";
import { wands } from "./wands";

/** Astro Marseille's meanings in Simplified Chinese (`@astro/meanings/marseille/zh`): same fields and paragraph counts as its English. */
export const marseilleZhMeanings: readonly Meaning[] = [...majors, ...wands, ...cups, ...swords, ...pentacles, ...extras].map((m) => ({ ...m, reflect: REFLECT_ZH[m.cardId] }));

const byId = new Map(marseilleZhMeanings.map((m) => [m.cardId, m]));

/** A card's Astro Marseille meaning in a language. */
export function marseilleMeaningIn(cardId: string, locale: "en" | "zh"): Meaning {
  if (locale === "en") return marseilleMeaning(cardId);
  const m = byId.get(cardId);
  if (!m) throw new UnknownCardError(cardId);
  return m;
}
