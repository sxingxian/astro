import { cardName, deckCards, deckNumeral, getCard, isMarseille, mfHasTitle, mfTitleKey, type Card, type CardDeck, type DeckId } from "@astro/cards";
import type { AppKey } from "@astro/copy";

/** Reads one app wording; both `useT()` and the session's `t` fit. */
type Tr = (key: AppKey) => string;

/**
 * How a Marseille card is printed, for `CardFace`'s `deck` and `art`: its numeral and title, and for Astro Marseille its
 * line art once `art` (from `useMarseille`, a chunk of its own) has loaded. Undefined for Astro's deck.
 */
export function deckFace(t: Tr, deck: CardDeck | undefined, id: string, art?: Readonly<Record<string, string>>): { numeral: string; title: string | null; art?: string } | undefined {
  if (!deck || !isMarseille(deck)) return undefined;
  const face = { numeral: deckNumeral(deck, getCard(id)), title: mfHasTitle(id) ? t(mfTitleKey(id) as AppKey) : null };
  return deck === "astro_marseille" && art ? { ...face, art: art[id] } : face;
}

/** A card's name as text: "La Justice · Justice" for a titled Marseille card, otherwise Astro's name. */
export function deckCardName(t: Tr, locale: "en" | "zh" | undefined, deck: CardDeck | undefined, id: string): string {
  const astro = cardName(id, locale);
  const title = deckFace(t, deck, id)?.title;
  return title && title !== astro ? `${title} · ${astro}` : astro;
}

// Lower case, full-width folded, accents dropped: "Épées" and "epees" match.
const norm = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").normalize("NFKC").toLowerCase();
// Marseille numerals only add up (IIII, VIIII, XVIIII), so "8" finds La Justice (VIII).
const numberOf = (numeral: string) => [...numeral].reduce((n, ch) => n + ({ I: 1, V: 5, X: 10 }[ch] ?? 0), 0);

/**
 * The card chooser's search: every word must start a word of the English name or appear in the Chinese one ("ten cups", "圣杯十"), or for a
 * Medieval Feathers card its title or printed number ("epees", "justice", "8"). `only` keeps Majors or Minors.
 */
export function searchCards(t: Tr, deck: DeckId, query: string, only: "major" | "minor" | null = null): Card[] {
  const words = norm(query).split(/\s+/).filter((w) => w && w !== "of" && w !== "the" && w !== "de");
  return deckCards(deck).filter((c) => {
    if (only && c.arcana !== only) return false;
    const face = deckFace(t, deck, c.id);
    const names = [norm(c.name), norm(cardName(c.id, "zh")), norm(face?.title ?? ""), face?.numeral ? String(numberOf(face.numeral)) : ""].join(" ");
    const tokens = names.split(/[\s']+/);
    // A number must match whole; a Latin word the start of a word ("roi" isn't "trois"); Chinese anywhere.
    return words.every((w) => (/^\d+$/.test(w) ? tokens.includes(w) : /^[a-z]/.test(w) ? tokens.some((x) => x.startsWith(w)) : names.includes(w)));
  });
}
