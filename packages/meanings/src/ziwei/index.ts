import { AUX_STARS, BRANCHES, BRIGHTNESS, BUREAUS, MAIN_STARS, MUTAGENS, PALACES, type AuxStar, type MainStar, type Mutagen, type Palace, type PatternKey, type StarPair } from "@astro/ziwei";
import { ziweiEn } from "./en";
import { POLARITIES, type AuxStarText, type Glosses, type MainStarText, type MutagenText, type PalaceText, type PatternText, type StarInPalaceText, type StarPairText, type ZiweiLibrary } from "./types";
import { ziweiZh } from "./zh";

export { POLARITIES } from "./types";
export type { AuxStarText, Glosses, Labels, Polarity, MainStarText, MutagenText, PalaceText, PatternText, StarInPalaceText, StarPairText, TimingTexts, ZiweiLibrary } from "./types";
export { birthMutagens, dailyReading, firstSentence, monthlyReading, palaceReadings, palaceStarsLine, starGroup, togetherReading, type CrossLine, type PalaceReading, type ReadingLine, type StarGroup, type TimingReading } from "./compose";

/**
 * Astro's Zi Wei library (spec 2026-12-09-ziwei-design §12): a separate entry (`@astro/meanings/ziwei`), loaded only
 * by Zi Wei screens. Owner overrides use the keys "ziwei.<kind>.<key>.<field>" with the same drafts, publish and
 * history as card meanings.
 */
export const ZIWEI_PREFIX = "ziwei.";

/** The gloss sets, in the order the portal lists them. */
export const GLOSS_SETS = ["minor", "changsheng", "boshi", "jiangqian", "suiqian", "tenGod"] as const;

export const ziweiLibrary = (locale: "en" | "zh"): ZiweiLibrary => (locale === "zh" ? ziweiZh : ziweiEn);

/** Every editable field: its override key, a label for the portal, and a length limit (characters). */
export interface ZiweiField {
  key: string;
  label: string;
  max: number;
}

const k = (kind: string, id: string, field: string) => `${ZIWEI_PREFIX}${kind}.${id}.${field}`;

export const ZIWEI_FIELDS: readonly ZiweiField[] = [
  ...PALACES.flatMap((p) => [
    { key: k("palace", p, "name"), label: `${p}: name`, max: 30 },
    { key: k("palace", p, "short"), label: `${p}: one line`, max: 80 },
    { key: k("palace", p, "about"), label: `${p}: about`, max: 700 }
  ]),
  ...MAIN_STARS.flatMap((s) => [
    { key: k("star", s, "name"), label: `${s}: name`, max: 30 },
    { key: k("star", s, "keywords"), label: `${s}: keywords (three, comma separated)`, max: 120 },
    { key: k("star", s, "portrait"), label: `${s}: portrait`, max: 900 },
    { key: k("star", s, "dim"), label: `${s}: when dim`, max: 300 }
  ]),
  ...AUX_STARS.flatMap((s) => [
    { key: k("star", s, "name"), label: `${s}: name`, max: 30 },
    { key: k("star", s, "about"), label: `${s}: about`, max: 500 }
  ]),
  ...MUTAGENS.flatMap((m) => [
    { key: k("mutagen", m, "name"), label: `${m}: name`, max: 30 },
    { key: k("mutagen", m, "about"), label: `${m}: about`, max: 500 }
  ]),
  ...ziweiEn.inPalace.map((e) => ({ key: k("in", `${e.star}_${e.palace}`, "text"), label: `${e.star} in ${e.palace}`, max: 700 })),
  ...ziweiEn.pairs.map((e) => ({ key: k("pair", `${e.pair}_${e.palace}`, "text"), label: `star group ${e.pair} in ${e.palace}`, max: 700 })),
  ...ziweiEn.patterns.flatMap((e) => [
    { key: k("pattern", e.pattern, "name"), label: `pattern ${e.pattern}: name`, max: 80 },
    { key: k("pattern", e.pattern, "text"), label: `pattern ${e.pattern}: meaning`, max: 700 }
  ]),
  ...MUTAGENS.flatMap((m) => PALACES.map((p) => ({ key: k("mut", `${m}_${p}`, "text"), label: `${m} in ${p}`, max: 500 }))),
  ...PALACES.map((p) => ({ key: k("month", p, "text"), label: `month in ${p}: focus`, max: 400 })),
  ...PALACES.map((p) => ({ key: k("year", p, "text"), label: `year in ${p}: what it runs through`, max: 400 })),
  ...(["lu", "ji"] as const).flatMap((m) => PALACES.map((p) => ({ key: k("together", `${m}_${p}`, "text"), label: `together: ${m} lands in the other's ${p} (keep {who})`, max: 400 }))),
  ...PALACES.map((p) => ({ key: k("day", p, "text"), label: `day in ${p}: lean on`, max: 300 })),
  { key: k("label", "borrows", "text"), label: "empty palace (keep {stars} and {palace})", max: 200 },
  ...BRIGHTNESS.map((b) => ({ key: k("label", `brightness_${b}`, "text"), label: `brightness ${b}`, max: 20 })),
  ...BUREAUS.map((b) => ({ key: k("label", `bureau_${b}`, "text"), label: `bureau ${b}`, max: 30 })),
  ...BRANCHES.map((b) => ({ key: k("label", `direction_${b}`, "text"), label: `direction ${b}`, max: 30 })),
  ...POLARITIES.map((x) => ({ key: k("label", `polarity_${x}`, "text"), label: `${x.replace("_", " ")}`, max: 20 })),
  ...GLOSS_SETS.flatMap((set) => Object.keys(ziweiEn.glosses[set]).map((id) => ({ key: k("gloss", `${set}_${id}`, "text"), label: `${set} ${id}: gloss`, max: 70 })))
];

/** Applies gloss overrides set by set; a set's keys are the English library's (the same in both languages). */
const glossesWith = (lib: ZiweiLibrary, o: (kind: string, id: string, field: string) => string | undefined): Glosses =>
  Object.fromEntries(
    GLOSS_SETS.map((set) => [set, Object.fromEntries(Object.entries(lib.glosses[set]).map(([id, text]) => [id, o("gloss", `${set}_${id}`, "text") ?? text]))])
  ) as unknown as Glosses;

const keywords = (text: string | undefined, fallback: readonly [string, string, string]): readonly [string, string, string] => {
  if (text === undefined) return fallback;
  const parts = text.split(/[,，、]/).map((p) => p.trim()).filter(Boolean);
  return parts.length === 3 ? [parts[0]!, parts[1]!, parts[2]!] : fallback;
};

/** The library in a language with the owner's published overrides applied. */
export function ziweiWith(locale: "en" | "zh", overrides: Readonly<Record<string, string>>): ZiweiLibrary {
  const lib = ziweiLibrary(locale);
  const o = (kind: string, id: string, field: string) => overrides[k(kind, id, field)];
  return {
    palaces: lib.palaces.map((p) => ({ ...p, name: o("palace", p.palace, "name") ?? p.name, short: o("palace", p.palace, "short") ?? p.short, about: o("palace", p.palace, "about") ?? p.about })),
    mainStars: lib.mainStars.map((s) => ({
      ...s,
      name: o("star", s.star, "name") ?? s.name,
      keywords: keywords(o("star", s.star, "keywords"), s.keywords),
      portrait: o("star", s.star, "portrait") ?? s.portrait,
      dim: o("star", s.star, "dim") ?? s.dim
    })),
    auxStars: lib.auxStars.map((s) => ({ ...s, name: o("star", s.star, "name") ?? s.name, about: o("star", s.star, "about") ?? s.about })),
    mutagens: lib.mutagens.map((m) => ({ ...m, name: o("mutagen", m.mutagen, "name") ?? m.name, about: o("mutagen", m.mutagen, "about") ?? m.about })),
    inPalace: lib.inPalace.map((e) => ({ ...e, text: o("in", `${e.star}_${e.palace}`, "text") ?? e.text })),
    pairs: lib.pairs.map((e) => ({ ...e, text: o("pair", `${e.pair}_${e.palace}`, "text") ?? e.text })),
    patterns: lib.patterns.map((e) => ({ ...e, name: o("pattern", e.pattern, "name") ?? e.name, text: o("pattern", e.pattern, "text") ?? e.text })),
    timing: {
      mutagenInPalace: Object.fromEntries(
        MUTAGENS.map((m) => [m, Object.fromEntries(PALACES.map((p) => [p, o("mut", `${m}_${p}`, "text") ?? lib.timing.mutagenInPalace[m][p]]))])
      ) as ZiweiLibrary["timing"]["mutagenInPalace"],
      monthFocus: Object.fromEntries(PALACES.map((p) => [p, o("month", p, "text") ?? lib.timing.monthFocus[p]])) as ZiweiLibrary["timing"]["monthFocus"],
      yearFocus: Object.fromEntries(PALACES.map((p) => [p, o("year", p, "text") ?? lib.timing.yearFocus[p]])) as ZiweiLibrary["timing"]["yearFocus"],
      // An edit that drops {who} is ignored, so the line always says whose palace it is.
      together: Object.fromEntries(
        (["lu", "ji"] as const).map((m) => [m, Object.fromEntries(PALACES.map((p) => [p, ((t) => (t !== undefined && t.includes("{who}") ? t : lib.timing.together[m][p]))(o("together", `${m}_${p}`, "text"))]))])
      ) as ZiweiLibrary["timing"]["together"],
      // An edit that drops a placeholder is ignored, so the line never shows "{stars}" or loses the star names.
      borrows: ((t) => (t !== undefined && t.includes("{stars}") && t.includes("{palace}") ? t : lib.timing.borrows))(o("label", "borrows", "text"))
    },
    labels: {
      brightness: Object.fromEntries(BRIGHTNESS.map((b) => [b, o("label", `brightness_${b}`, "text") ?? lib.labels.brightness[b]])) as ZiweiLibrary["labels"]["brightness"],
      bureau: Object.fromEntries(BUREAUS.map((b) => [b, o("label", `bureau_${b}`, "text") ?? lib.labels.bureau[b]])) as ZiweiLibrary["labels"]["bureau"],
      direction: Object.fromEntries(BRANCHES.map((b) => [b, o("label", `direction_${b}`, "text") ?? lib.labels.direction[b]])) as ZiweiLibrary["labels"]["direction"],
      polarity: Object.fromEntries(POLARITIES.map((x) => [x, o("label", `polarity_${x}`, "text") ?? lib.labels.polarity[x]])) as ZiweiLibrary["labels"]["polarity"]
    },
    glosses: glossesWith(lib, o)
  };
}

/** Look-ups by key. */
export const palaceText = (lib: ZiweiLibrary, p: Palace): PalaceText => lib.palaces.find((x) => x.palace === p)!;
export const mainStarText = (lib: ZiweiLibrary, s: MainStar): MainStarText => lib.mainStars.find((x) => x.star === s)!;
export const auxStarText = (lib: ZiweiLibrary, s: AuxStar): AuxStarText => lib.auxStars.find((x) => x.star === s)!;
export const mutagenText = (lib: ZiweiLibrary, m: Mutagen): MutagenText => lib.mutagens.find((x) => x.mutagen === m)!;
/** A star group's meaning in a palace, if written. */
export const starPairText = (lib: ZiweiLibrary, pair: StarPair, p: Palace): StarPairText | undefined => lib.pairs.find((x) => x.pair === pair && x.palace === p);
/** A pattern's name and meaning. */
export const patternText = (lib: ZiweiLibrary, key: PatternKey): PatternText => lib.patterns.find((x) => x.pattern === key)!;
/** A main star's meaning in a palace. */
export const starInPalaceText = (lib: ZiweiLibrary, s: MainStar, p: Palace): StarInPalaceText | undefined => lib.inPalace.find((x) => x.star === s && x.palace === p);
export { branchPinyin, MINOR_EN, stemPinyin, zwNames, type ZiweiNames } from "./names";
