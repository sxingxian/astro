// Links, pages and sample pictures for the landing site. Every piece of wording lives in @astro/copy (edited in
// the admin portal) and is read through content/copy.ts.
import type { Locale } from "./copy";

export const APP_URL = "https://astroapp.midnightpoetry.studio";

export const links = {
  today: `${APP_URL}/today`,
  chart: `${APP_URL}/chart`,
  signIn: `${APP_URL}/sign-in`,
  terms: `${APP_URL}/terms`,
  privacy: `${APP_URL}/privacy`,
  how: `${APP_URL}/how-we-read`,
  // The app's Ask page, with the option already chosen.
  deeperAi: `${APP_URL}/ask?kind=ai`,
  deeperHuman: `${APP_URL}/ask?kind=reader`
} as const;

/** The app's links from a page in one language: from a Chinese page they open the app in Chinese (?lang=zh). */
export function linksFor(lang: Locale): Record<keyof typeof links, string> {
  if (lang === "en") return links;
  const withLang = (url: string) => `${url}${url.includes("?") ? "&" : "?"}lang=zh`;
  return Object.fromEntries(Object.entries(links).map(([k, v]) => [k, withLang(v)])) as Record<keyof typeof links, string>;
}

/** The site's pages: the home page and one page per way to read, each in English and Chinese. */
export const PAGE_IDS = ["home", "tarot", "oracle", "guide", "ziwei"] as const;
export type PageId = (typeof PAGE_IDS)[number];
export type ServiceId = Exclude<PageId, "home">;
/** In the app's order (spec 2026-12-20 §4): Tarot, Oracle, Tarot + Oracle (guidance cards), then Zi Wei Dou Shu. */
export const SERVICES: readonly ServiceId[] = ["tarot", "oracle", "guide", "ziwei"];
/** Each way's name, as the menu shows it. */
export const NAV_KEY = { tarot: "landing.header.nav_tarot", oracle: "landing.header.nav_oracle", guide: "landing.header.nav_guidance", ziwei: "landing.header.nav_ziwei" } as const;

const PATHS: Record<PageId, string> = { home: "/", tarot: "/tarot/", oracle: "/oracle-cards/", guide: "/guidance-cards/", ziwei: "/zi-wei-dou-shu/" };

/** A page's address in one language: "/tarot/" or "/zh/tarot/". */
export function pageHref(page: PageId, lang: Locale): string {
  return lang === "zh" ? `/zh${PATHS[page]}` : PATHS[page];
}

/** Each language's home page, for hreflang and the language link. */
export const PAGES = { en: pageHref("home", "en"), zh: pageHref("home", "zh") } as const;

/** Wording published while the page had numbered chapters ("VI · The thread") keeps its words, not its old numeral. */
export function plainLabel(text: string): string {
  return text.replace(/^\s*[IVXLC]+\s*·\s*/, "");
}

/**
 * The sample Zi Wei chart in the pictures: the twelve palaces around the square, by grid row and column, the order
 * they light up in (starting at Life), and the stars shown in each. Illustrative only, not anyone's chart.
 */
export const sampleChart = [
  { palace: "siblings", row: 1, col: 1, ring: 12, stars: "天机" },
  { palace: "life", row: 1, col: 2, ring: 1, stars: "紫微 · 天府" },
  { palace: "parents", row: 1, col: 3, ring: 2, stars: "太阴" },
  { palace: "inner", row: 1, col: 4, ring: 3, stars: "贪狼" },
  { palace: "partner", row: 2, col: 1, ring: 11, stars: "太阳" },
  { palace: "home", row: 2, col: 4, ring: 4, stars: "巨门" },
  { palace: "children", row: 3, col: 1, ring: 10, stars: "武曲" },
  { palace: "career", row: 3, col: 4, ring: 5, stars: "天相" },
  { palace: "wealth", row: 4, col: 1, ring: 9, stars: "天同" },
  { palace: "health", row: 4, col: 2, ring: 8, stars: "七杀" },
  { palace: "travel", row: 4, col: 3, ring: 7, stars: "天梁" },
  { palace: "friends", row: 4, col: 4, ring: 6, stars: "廉贞" }
] as const;
export type SamplePalace = (typeof sampleChart)[number]["palace"];

/** Cards in the pictures. */
export const heroCardId = "the-star";
export const tarotCards = { picked: "the-hermit", reversed: "six-of-cups" } as const;
export const guidanceCards = { theme: "oracle-courage", advice: "oracle-clarity", tarot: ["the-magician", "temperance", "the-world"] } as const;
/** Oracle three in the pictures: Keep, Release, Embrace. */
export const oracleThree = ["oracle-gratitude", "oracle-rest", "oracle-becoming"] as const;

export const threadExample = { cardId: "the-star", suitPcts: [38, 24, 21, 17] } as const;
