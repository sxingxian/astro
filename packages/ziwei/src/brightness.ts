/**
 * Astro's own brightness (庙旺得利平不陷) for the 14 main stars and the 14 helpful and testing stars, by star and
 * palace branch. It replaces the engine's, so the chart matches the reference app the owner chose (21 Dec 2026).
 *
 * Source: the 全书派 table `SB_QS` of Renhuai123/ziwei-doushu (MIT License, Copyright (c) 2026 紫微研究), whose author
 * matched it against mainstream chart software set to "依据斗数全书". Checked against the reference app on seven
 * charts (claude/zi-wei-detailed-chart-plan.md). Astro follows the app where they differ:
 * - 天马 in 申 is 庙 (the table has 旺).
 * - 辛 years put 天魁 in 寅 and 天钺 in 午 (see `reference.ts`), which the table has no value for: the app shows 庙 and 旺.
 *
 * Each string is twelve letters, 子 first: M 庙, W 旺, D 得, L 利, P 平, B 不, X 陷, and "." where the star never sits.
 */
import { BRANCHES, type Branch, type Brightness, type Star } from "./keys.ts";

const TABLE: Record<Star, string> = {
  zi_wei: "PMWWDWMMWWDW",
  tian_ji: "MXDWLPMXDWLP",
  tai_yang: "XBWMWWWDDPBX",
  wu_qu: "WMDLMPWMDLMP",
  tian_tong: "WBLPPMXBWPPM",
  lian_zhen: "PLMPLXPLMPLX",
  tian_fu: "MMMDMDWMDWMD",
  tai_yin: "MMWXXXBBLWWM",
  tan_lang: "WMPLMXWMPLMX",
  ju_men: "WBMMXWWBMMXW",
  tian_xiang: "MMMXDDMDMXDD",
  tian_liang: "MWMMMDMWXDMX",
  qi_sha: "WMMWMPWMMWMP",
  po_jun: "MWDXWPMWDXWP",
  zuo_fu: "WMMXMPWMPXMB",
  you_bi: "MMWXMPWMBXMP",
  wen_chang: "DMXLDMXLDMXL",
  wen_qu: "DMPWDMXWDMXW",
  tian_kui: "WWMM..M....W",
  tian_yue: "..W..WWWMM..",
  qing_yang: "XM.XM.XM.XM.",
  tuo_luo: ".MX.MX.MX.MX",
  huo_xing: "XDMLXDMLXDML",
  ling_xing: "XDMLXDMLXDML",
  di_kong: "PXXPXMMPMMXX",
  di_jie: "XXPPXBMPMPPX",
  lu_cun: "M.MM.MM.MM.M",
  tian_ma: "..W..P..M..P",
};

const LETTER: Record<string, Brightness> = { M: "miao", W: "wang", D: "de", L: "li", P: "ping", B: "bu", X: "xian" };

/** The brightness of a star in a palace, or null where the table has none. */
export function brightnessOf(star: Star, branch: Branch): Brightness | null {
  return LETTER[TABLE[star][BRANCHES.indexOf(branch)] ?? "."] ?? null;
}
