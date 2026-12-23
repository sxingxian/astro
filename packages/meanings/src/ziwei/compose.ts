import { BRANCHES, PALACES, pairOf, STEM_MUTAGENS, type Branch, type MainStar, type Mutagen, type Palace, type Star, type StarPair, type ZiweiChart, type ChartPalace } from "@astro/ziwei";
import type { Timing, TimingLayer } from "@astro/ziwei/engine";
import type { ZiweiLibrary } from "./types";

/**
 * The free monthly reading and the paid daily insight (spec §5.2, §5.3), assembled from the library: no AI.
 * - Focus / Lean on: the line for the palace the month (or day) runs through, and that palace's main stars.
 * - Help: where the month's (or day's) 化禄 lands on the birth chart.
 * - Watch / Go easy: where its 化忌 lands.
 * Pure and quick, so it runs in the browser for guests (nothing is sent) and anywhere else it's needed.
 */

export interface ReadingLine {
  /** The star the transformation lands on, and the palace it sits in on the birth chart. */
  star: Star;
  palace: Palace;
  text: string;
}

export interface TimingReading {
  /** The palace this month (or day) runs through. */
  palace: Palace;
  branch: Branch;
  /** Focus (month) or Lean on (day). */
  focus: string;
  /** The palace's main stars in words, or the "borrows" line for an empty palace. */
  stars: string;
  help: ReadingLine | null;
  watch: ReadingLine | null;
}

const palaceAt = (chart: ZiweiChart, b: Branch): ChartPalace => chart.palaces[BRANCHES.indexOf(b)]!;
const opposite = (b: Branch): Branch => BRANCHES[(BRANCHES.indexOf(b) + 6) % 12]!;

function starName(lib: ZiweiLibrary, star: Star, locale: "en" | "zh"): string {
  const main = lib.mainStars.find((s) => s.star === star);
  const aux = lib.auxStars.find((s) => s.star === star);
  const entry = main ?? aux;
  if (!entry) return star;
  // English: "Emperor (Zi Wei)"; Chinese: "紫微" (the pinyin field holds the Chinese name in the zh library).
  return locale === "zh" ? entry.pinyin : `${entry.name} (${entry.pinyin})`;
}

const list = (names: string[], locale: "en" | "zh") =>
  locale === "zh" ? names.join("、") : names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * The star group (星系) a palace is read by: its own main stars, or, for an empty palace, the stars across the chart
 * read in this palace (借星安宫, as the reference app and the monthly reading do). `text` is the pair's meaning in this
 * palace when there is a pair and it's written, else each star's own meaning here; `pair` is null for one star.
 */
export interface StarGroup {
  stars: MainStar[];
  borrowed: boolean;
  pair: StarPair | null;
  /** The pair's meaning in this palace, or null (one star, or a pair not written yet). */
  pairText: string | null;
}

export function starGroup(lib: ZiweiLibrary, chart: ZiweiChart, b: Branch): StarGroup {
  const own = palaceAt(chart, b);
  const borrowed = own.main.length === 0;
  const stars = (borrowed ? palaceAt(chart, opposite(b)) : own).main.map((s) => s.star as MainStar);
  const pair = pairOf(stars);
  const pairText = pair ? (lib.pairs.find((x) => x.pair === pair && x.palace === own.palace)?.text ?? null) : null;
  return { stars, borrowed, pair, pairText };
}

/** The palace's main stars in words; an empty palace borrows the opposite palace's main stars. */
export function palaceStarsLine(lib: ZiweiLibrary, chart: ZiweiChart, b: Branch, locale: "en" | "zh"): string {
  const p = palaceAt(chart, b);
  if (p.main.length > 0) return list(p.main.map((s) => starName(lib, s.star as MainStar, locale)), locale);
  const across = palaceAt(chart, opposite(b));
  const acrossName = lib.palaces.find((x) => x.palace === across.palace)?.name ?? across.palace;
  return lib.timing.borrows.replace("{stars}", list(across.main.map((s) => starName(lib, s.star, locale)), locale)).replace("{palace}", acrossName);
}

function landing(lib: ZiweiLibrary, chart: ZiweiChart, layer: TimingLayer, mutagen: "lu" | "ji"): ReadingLine | null {
  const star = layer.mutagens[mutagen];
  const p = chart.palaces.find((x) => x.main.some((s) => s.star === star) || x.aux.some((s) => s.star === star));
  if (!p) return null;
  return { star, palace: p.palace, text: lib.timing.mutagenInPalace[mutagen][p.palace] };
}

function reading(lib: ZiweiLibrary, chart: ZiweiChart, layer: TimingLayer, focus: Record<Palace, string>, locale: "en" | "zh"): TimingReading {
  const p = palaceAt(chart, layer.branch);
  return {
    palace: p.palace,
    branch: p.branch,
    focus: focus[p.palace],
    stars: palaceStarsLine(lib, chart, p.branch, locale),
    help: landing(lib, chart, layer, "lu"),
    watch: landing(lib, chart, layer, "ji")
  };
}

/** The free monthly reading for the lunar month in `timing`. */
export const monthlyReading = (lib: ZiweiLibrary, chart: ZiweiChart, timing: Pick<Timing, "month">, locale: "en" | "zh"): TimingReading =>
  reading(lib, chart, timing.month, lib.timing.monthFocus, locale);

/** The daily insight (Daily pass) for the day in `timing`. `leanOn` comes from the server (`@astro/meanings/ziwei-day`). */
export const dailyReading = (lib: ZiweiLibrary, chart: ZiweiChart, timing: Pick<Timing, "day">, locale: "en" | "zh", leanOn: Record<Palace, string>): TimingReading =>
  reading(lib, chart, timing.day, leanOn, locale);

/** The first sentence of a meaning: a one-line lead for lists. Ends at 。！？, or at . ! ? before a space or the end. */
export function firstSentence(text: string): string {
  const m = /^.+?(?:[.!?](?=\s|$)|[。！？])/su.exec(text.trim());
  return (m ? m[0] : text).trim();
}

/** One palace in the full chart reading (命盘分析). */
export interface PalaceReading {
  palace: Palace;
  branch: Branch;
  /** The star group it's read by (borrowed from across the chart when the palace is empty). */
  stars: MainStar[];
  borrowed: boolean;
  /** The group's meaning here: the pair's, else the one star's, else the palace's own description. */
  text: string;
  lead: string;
}

/** All twelve palaces in their classic order (命宫 first), each read by its star group. */
export function palaceReadings(lib: ZiweiLibrary, chart: ZiweiChart): PalaceReading[] {
  return PALACES.map((palace) => {
    const p = chart.palaces.find((x) => x.palace === palace)!;
    const g = starGroup(lib, chart, p.branch);
    const one = g.stars.length === 1 ? lib.inPalace.find((x) => x.star === g.stars[0] && x.palace === palace)?.text : undefined;
    const text = g.pairText ?? one ?? lib.palaces.find((x) => x.palace === palace)!.about;
    return { palace, branch: p.branch, stars: g.stars, borrowed: g.borrowed, text, lead: firstSentence(text) };
  });
}

/** Where the birth year's four transformations land: the star and its palace. */
export function birthMutagens(chart: ZiweiChart): Record<Mutagen, { star: Star; palace: Palace }> {
  const out = {} as Record<Mutagen, { star: Star; palace: Palace }>;
  for (const p of chart.palaces) for (const s of [...p.main, ...p.aux]) if (s.mutagen) out[s.mutagen] = { star: s.star, palace: p.palace };
  return out;
}

/** One person's birth-year 化禄 or 化忌 landing in the other person's chart. */
export interface CrossLine {
  mutagen: "lu" | "ji";
  star: Star;
  /** The palace of the receiving chart the star sits in. */
  palace: Palace;
  text: string;
}

/**
 * Together (合盘, Part 7): how two charts meet, from the library alone. `mine`: where my birth year's 化禄 and 化忌
 * land in their chart; `theirs`: where theirs land in mine; `shared`: palaces where both charts have a bright (庙/旺)
 * main star. It describes how two charts meet, never whether a relationship will last: no scores.
 */
export function togetherReading(lib: ZiweiLibrary, me: ZiweiChart, them: ZiweiChart, locale: "en" | "zh"): { mine: CrossLine[]; theirs: CrossLine[]; shared: Palace[] } {
  const cross = (from: ZiweiChart, to: ZiweiChart, who: string): CrossLine[] =>
    (["lu", "ji"] as const).flatMap((m) => {
      const star = STEM_MUTAGENS[from.yearStem][m];
      const p = to.palaces.find((x) => x.main.some((s) => s.star === star) || x.aux.some((s) => s.star === star));
      return p ? [{ mutagen: m, star, palace: p.palace, text: lib.timing.together[m][p.palace].replaceAll("{who}", who) }] : [];
    });
  const bright = (c: ZiweiChart, palace: Palace) => c.palaces.find((x) => x.palace === palace)!.main.some((s) => s.brightness === "miao" || s.brightness === "wang");
  return {
    mine: cross(me, them, locale === "zh" ? "对方的" : "their"),
    theirs: cross(them, me, locale === "zh" ? "你的" : "your"),
    shared: PALACES.filter((p) => bright(me, p) && bright(them, p))
  };
}
