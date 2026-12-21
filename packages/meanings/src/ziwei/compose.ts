import { BRANCHES, pairOf, type Branch, type MainStar, type Palace, type Star, type StarPair, type ZiweiChart, type ChartPalace } from "@astro/ziwei";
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
  // English: "Zi Wei (Emperor)"; Chinese: "紫微" (the pinyin field holds the Chinese name in the zh library).
  return locale === "zh" ? entry.pinyin : `${entry.pinyin} (${entry.name})`;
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
