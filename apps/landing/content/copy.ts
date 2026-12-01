import { readFileSync } from "node:fs";
import { join } from "node:path";
import { catalogue, type LandingKey, type Locale } from "@astro/copy";
import { zhLanding } from "@astro/copy/zh";

export type { Locale };

interface Published {
  version: number;
  overrides: Record<string, string>;
}

const cached = new Map<Locale, Published>();

/**
 * The wording published from the admin portal, written to content/published.json (English) and
 * content/published.zh.json (Chinese) by scripts/fetch-copy.mjs before the build (already checked against the
 * catalogue there). Read at build time only: these components never run in the browser. A production build without
 * the files stops rather than quietly using the defaults.
 */
function published(lang: Locale): Published {
  const hit = cached.get(lang);
  if (hit) return hit;
  const base = process.env.COPY_PUBLISHED_PATH ?? join(process.cwd(), "content/published.json");
  const path = lang === "zh" ? base.replace(/\.json$/, ".zh.json") : base;
  let value: Published;
  try {
    value = JSON.parse(readFileSync(path, "utf8")) as Published;
  } catch {
    if (process.env.NODE_ENV === "production") throw new Error(`${path} is missing: the build runs scripts/fetch-copy.mjs first`);
    value = { version: 0, overrides: {} };
  }
  cached.set(lang, value);
  return value;
}

/** The landing wording in one language: published overrides over that language's defaults. Rendered as text, never HTML. */
export function wording(lang: Locale = "en") {
  const copy = (key: LandingKey): string => published(lang).overrides[key] ?? (lang === "zh" ? zhLanding[key] : catalogue[key].default);
  /** Headings written over several lines in the portal, one string per line. */
  const copyLines = (key: LandingKey): string[] => copy(key).split(/\r?\n/);
  return { copy, copyLines, version: published(lang).version };
}

/** English, as before (the page's metadata and tests). */
export const copy = (key: LandingKey): string => wording("en").copy(key);
export const copyLines = (key: LandingKey): string[] => wording("en").copyLines(key);
export const copyVersion = (): number => wording("en").version;
