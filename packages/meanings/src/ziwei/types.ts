import type { AuxStar, BoShi, Branch, Brightness, Bureau, ChangSheng, JiangQian, MainStar, MinorStar, Mutagen, Palace, PatternKey, StarPair, SuiQian, TenGod } from "@astro/ziwei";

/**
 * The Zi Wei library (spec 2026-12-09-ziwei-design §5.6, §12): Astro's own words for the chart, in English and 中文.
 * Batch 1: palaces, stars, transformations and labels. Batch 2: star-in-palace meanings. Batch 3: the lines the
 * monthly and daily readings are built from. Overrides use the keys "ziwei.<kind>.<key>.<field>".
 */

export interface PalaceText {
  palace: Palace;
  /** Display name, e.g. "Life", "Inner life". */
  name: string;
  /** What this palace covers, in one short line (2–8 words). */
  short: string;
  /** What the palace is about, written to the person: 40–80 words. */
  about: string;
}

export interface MainStarText {
  star: MainStar;
  /** Astro's name for the star, e.g. "Emperor". Shown after the pinyin: "Zi Wei · Emperor". */
  name: string;
  pinyin: string;
  keywords: readonly [string, string, string];
  /** The star as a character: its gifts and its shadow, 60–110 words. */
  portrait: string;
  /** One line for when it sits dim (陷 or 不): 10–30 words. */
  dim: string;
}

export interface AuxStarText {
  star: AuxStar;
  name: string;
  pinyin: string;
  /** Helpful, difficult, or neither (禄存, 天马). */
  kind: "helpful" | "difficult" | "other";
  /** What it adds to a palace: 25–60 words. */
  about: string;
}

export interface MutagenText {
  mutagen: Mutagen;
  name: string;
  /** What it marks on a star: 25–50 words. */
  about: string;
}

/** One main star in one palace (batch 2: 14 × 12 = 168): what it says there, written to the person, 35–70 words. */
export interface StarInPalaceText {
  star: MainStar;
  palace: Palace;
  text: string;
}

export const ip = (star: MainStar, palace: Palace, text: string): StarInPalaceText => ({ star, palace, text });

/** A pair of main stars sharing a palace, read together as one star group (星系): 24 pairs × 12 palaces, 35–70 words. */
export interface StarPairText {
  pair: StarPair;
  palace: Palace;
  text: string;
}

export const sp = (pair: StarPair, palace: Palace, text: string): StarPairText => ({ pair, palace, text });

/** A classic pattern (格局): a short name and its meaning. EN 40–75 words, 中文 60–150 characters. */
export interface PatternText {
  pattern: PatternKey;
  name: string;
  text: string;
}

export const pt = (pattern: PatternKey, name: string, text: string): PatternText => ({ pattern, name, text });

/** Batch 3: the lines the monthly and daily readings are built from. */
export interface TimingTexts {
  /** Each transformation landing in each palace: 20–45 words. Used for Help (化禄) and Watch / Go easy (化忌), and later for decade and year screens. */
  mutagenInPalace: Record<Mutagen, Record<Palace, string>>;
  /** Monthly reading, Focus: the month running through a palace. 12–40 words. */
  monthFocus: Record<Palace, string>;
  /**
   * Together (Part 7): one person's birth-year 化禄 or 化忌 landing in a palace of another person's chart. `{who}` is the
   * receiver's possessive ("your"/"their", "你的"/"对方的"), so one line reads both ways. 15–40 words.
   */
  together: Record<"lu" | "ji", Record<Palace, string>>;
  /** Year ahead (Part 5): the year running through a palace (流年命宫). 15–45 words. */
  yearFocus: Record<Palace, string>;
  /** An empty palace borrows the opposite palace's stars. Placeholders: {stars}, {palace}. */
  borrows: string;
}

/** 阳男, 阴男, 阳女, 阴女: the year's polarity with "calculate as" (shown on the person's own chart only). */
export const POLARITIES = ["yang_male", "yin_male", "yang_female", "yin_female"] as const;
export type Polarity = (typeof POLARITIES)[number];

export interface Labels {
  brightness: Record<Brightness, string>;
  bureau: Record<Bureau, string>;
  /** The direction each palace faces (detailed chart). */
  direction: Record<Branch, string>;
  polarity: Record<Polarity, string>;
}

/** Short glosses for the detailed chart (minor stars, spirits, 十神). */
export interface Glosses {
  minor: Record<MinorStar, string>;
  changsheng: Record<ChangSheng, string>;
  boshi: Record<BoShi, string>;
  jiangqian: Record<JiangQian, string>;
  suiqian: Record<SuiQian, string>;
  tenGod: Record<TenGod, string>;
}

export interface ZiweiLibrary {
  palaces: readonly PalaceText[];
  mainStars: readonly MainStarText[];
  auxStars: readonly AuxStarText[];
  mutagens: readonly MutagenText[];
  /** All 168 star-in-palace meanings (14 main stars × 12 palaces). */
  inPalace: readonly StarInPalaceText[];
  /** Star-group meanings for the pairs written so far (key order); a pair without text falls back to each star's own. */
  pairs: readonly StarPairText[];
  /** All 40 patterns, in catalogue order. */
  patterns: readonly PatternText[];
  timing: TimingTexts;
  labels: Labels;
  glosses: Glosses;
}
