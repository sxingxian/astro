import { BRANCHES, MUTAGENS, type Branch, type Mutagen, type Star, type Stem } from "./keys.ts";
import type { ZiweiChart } from "./chart.ts";

/**
 * The four transformations (禄 权 科 忌) each heavenly stem gives, as iztro's default method has them. Used for the
 * detailed chart's 四化 and 飞星 lenses; a test checks it against the engine.
 */
export const STEM_MUTAGENS: Record<Stem, Record<Mutagen, Star>> = {
  jia: { lu: "lian_zhen", quan: "po_jun", ke: "wu_qu", ji: "tai_yang" },
  yi: { lu: "tian_ji", quan: "tian_liang", ke: "zi_wei", ji: "tai_yin" },
  bing: { lu: "tian_tong", quan: "tian_ji", ke: "wen_chang", ji: "lian_zhen" },
  ding: { lu: "tai_yin", quan: "tian_tong", ke: "tian_ji", ji: "ju_men" },
  wu: { lu: "tan_lang", quan: "tai_yin", ke: "you_bi", ji: "tian_ji" },
  ji: { lu: "wu_qu", quan: "tan_lang", ke: "tian_liang", ji: "wen_qu" },
  geng: { lu: "tai_yang", quan: "wu_qu", ke: "tai_yin", ji: "tian_tong" },
  xin: { lu: "ju_men", quan: "tai_yang", ke: "wen_qu", ji: "wen_chang" },
  ren: { lu: "tian_liang", quan: "zi_wei", ke: "zuo_fu", ji: "wu_qu" },
  gui: { lu: "po_jun", quan: "ju_men", ke: "tai_yin", ji: "tan_lang" }
};

/** The palace a star sits in. Every star a stem transforms is on every chart. */
export function starBranch(chart: ZiweiChart, star: Star): Branch {
  const p = chart.palaces.find((x) => x.main.some((s) => s.star === star) || x.aux.some((s) => s.star === star));
  if (!p) throw new Error(`star not on chart: ${star}`);
  return p.branch;
}

/** Where a palace's stem sends its four transformations (飞星), in 禄 权 科 忌 order. */
export function flyFrom(chart: ZiweiChart, from: Branch): { mutagen: Mutagen; star: Star; to: Branch }[] {
  const stem = chart.palaces[BRANCHES.indexOf(from)]!.stem;
  return MUTAGENS.map((m) => ({ mutagen: m, star: STEM_MUTAGENS[stem][m], to: starBranch(chart, STEM_MUTAGENS[stem][m]) }));
}

/** 自化: the transformations a palace's own stem puts on stars inside that palace. */
export const selfMutagens = (chart: ZiweiChart, b: Branch): Mutagen[] => flyFrom(chart, b).filter((f) => f.to === b).map((f) => f.mutagen);

/**
 * 来因宫: the palace from 寅 to 亥 whose stem is the birth year's stem. 子 and 丑 repeat the stems of 寅 and 卯, so
 * they are never it.
 */
export function laiyin(chart: ZiweiChart): Branch {
  const b = BRANCHES.slice(2).find((x) => chart.palaces[BRANCHES.indexOf(x)]!.stem === chart.yearStem);
  if (!b) throw new Error("no 来因 palace");
  return b;
}

