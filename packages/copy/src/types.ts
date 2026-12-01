export type Surface = "landing" | "app" | "email" | "legal";

/** The languages Astro is written in. Anything else read from a cookie, header or body counts as English. */
export type Locale = "en" | "zh";
export const LOCALES: readonly Locale[] = ["en", "zh"];
export const asLocale = (x: unknown): Locale => (x === "zh" ? "zh" : "en");

/** One piece of wording: where it shows, its default (today's text), its length limit and its {placeholders}. */
export interface CopyEntry {
  key: string;
  surface: Surface;
  group: string;
  label: string;
  where: string;
  default: string;
  max: number;
  placeholders: readonly string[];
  /** "doc" entries hold a JSON block document (doc.ts) instead of plain text. */
  format?: "text" | "doc";
}

export type EntrySpec = Omit<CopyEntry, "key" | "surface" | "placeholders">;
