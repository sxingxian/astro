// Links and card choices for the landing page. Every piece of wording lives in @astro/copy (edited in the admin
// portal) and is read through content/copy.ts.
export const APP_URL = "https://astroapp.midnightpoetry.studio";

export const links = {
  today: `${APP_URL}/today`,
  signIn: `${APP_URL}/sign-in`,
  terms: `${APP_URL}/terms`,
  privacy: `${APP_URL}/privacy`,
  deeperAi: `${APP_URL}/deeper?tier=ai`,
  deeperHuman: `${APP_URL}/deeper?tier=human`
} as const;

/** The app's links from a page in one language: from the Chinese page they open the app in Chinese (?lang=zh). */
export function linksFor(lang: "en" | "zh"): Record<keyof typeof links, string> {
  if (lang === "en") return links;
  const withLang = (url: string) => `${url}${url.includes("?") ? "&" : "?"}lang=zh`;
  return Object.fromEntries(Object.entries(links).map(([k, v]) => [k, withLang(v)])) as Record<keyof typeof links, string>;
}

/** Each language's landing page, for hreflang and the language link. */
export const PAGES = { en: "/", zh: "/zh/" } as const;

/** The chapters in page order. Each chapter's number comes from its place here, so moving one never leaves a wrong numeral. */
export const chapterIds = ["top", "why", "deck", "pairs", "own", "thread", "seasons", "promise", "deeper", "faq"] as const;
export type ChapterId = (typeof chapterIds)[number];

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

/**
 * "III · The deck": the chapter's number, then its name. Wording published before the numbers moved into the code
 * still starts with its old numeral ("II · The deck"); that one is dropped so the page never shows two.
 */
export function chapterLabel(id: ChapterId, name: string): string {
  return `${ROMAN[chapterIds.indexOf(id)]} · ${name.replace(/^\s*[IVXLC]+\s*·\s*/, "")}`;
}

export const deckCardId = "the-star";

export const pairCards = [
  { major: "the-tower", minor: "five-of-pentacles" },
  { major: "strength", minor: "three-of-cups" },
  { major: "the-sun", minor: "page-of-wands" }
] as const;

/** The cards in the "Your deck" example: one reversed, as a logged draw can be. */
export const ownDeckExample = [
  { cardId: "the-hermit", reversed: false },
  { cardId: "six-of-cups", reversed: true },
  { cardId: "the-sun", reversed: false }
] as const;

export const threadExample = { cardId: "the-star", suitPcts: [38, 24, 21, 17] } as const;
