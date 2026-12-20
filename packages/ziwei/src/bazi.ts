import { STEMS, type Stem } from "./keys.ts";

/** 十神: what another stem is to the day stem (日主), by element and polarity. */
export const TEN_GODS = ["bi_jian", "jie_cai", "shi_shen", "shang_guan", "pian_cai", "zheng_cai", "qi_sha", "zheng_guan", "pian_yin", "zheng_yin"] as const;
export type TenGod = (typeof TEN_GODS)[number];
export const TEN_GOD_ZH: Record<TenGod, string> = {
  bi_jian: "比肩", jie_cai: "劫财", shi_shen: "食神", shang_guan: "伤官", pian_cai: "偏财",
  zheng_cai: "正财", qi_sha: "七杀", zheng_guan: "正官", pian_yin: "偏印", zheng_yin: "正印"
};

/**
 * Stems pair into elements in order (甲乙 wood, 丙丁 fire, 戊己 earth, 庚辛 metal, 壬癸 water), and each element
 * feeds the next one round. Step 0 is the same element, 1 the one the day feeds, 2 the one it controls, 3 the one that
 * controls it, 4 the one that feeds it; same polarity gives the first name of each pair.
 */
export function tenGod(day: Stem, other: Stem): TenGod {
  const d = STEMS.indexOf(day);
  const o = STEMS.indexOf(other);
  const step = (Math.floor(o / 2) - Math.floor(d / 2) + 5) % 5;
  return TEN_GODS[step * 2 + (d % 2 === o % 2 ? 0 : 1)]!;
}
