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

export const chapterIds = ["top", "deck", "pairs", "thread", "promise", "deeper"] as const;

export const deckCardId = "the-star";

export const pairCards = [
  { major: "the-tower", minor: "five-of-pentacles" },
  { major: "strength", minor: "three-of-cups" },
  { major: "the-sun", minor: "page-of-wands" }
] as const;

export const threadExample = { cardId: "the-star", suitPcts: [38, 24, 21, 17] } as const;
