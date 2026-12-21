import { UnknownCardError } from "@astro/cards";
import type { Meaning } from "../types";
import { cups } from "./cups";
import { extras } from "./extras";
import { majors } from "./majors";
import { pentacles } from "./pentacles";
import { swords } from "./swords";
import { wands } from "./wands";
import { REFLECT } from "../reflect";

/**
 * Astro Marseille's own meanings (owner-approved, 5 Dec 2026), a second set beside Astro's for draws from the
 * `astro_marseille` deck: a separate entry (`@astro/meanings/marseille`) so Astro-deck pages never load it. Same fields
 * and house limits as Astro's set; overrides use the keys "marseille.<cardId>.<field>" (`applyOverrides(m, o, "marseille.")`).
 */
export const marseilleMeanings: readonly Meaning[] = [...majors, ...wands, ...cups, ...swords, ...pentacles, ...extras].map((m) => ({ ...m, reflect: REFLECT[m.cardId] }));

const byId = new Map(marseilleMeanings.map((m) => [m.cardId, m]));

export function marseilleMeaning(cardId: string): Meaning {
  const m = byId.get(cardId);
  if (!m) throw new UnknownCardError(cardId);
  return m;
}
