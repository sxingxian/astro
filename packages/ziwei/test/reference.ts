/**
 * A second, independent way to place the core of a chart, written from the classical rules rather than from the
 * engine's code. The golden tests check the engine against it on hundreds of birth moments.
 *
 * Covers: Life and Body palaces, palace stems (五虎遁), the bureau (纳音 of the Life palace), the fourteen main stars,
 * the birth year's four transformations, and the ten-year periods.
 */
import { LunarUtil, Solar } from "lunar-typescript";
import { BRANCHES, BUREAUS, MAIN_STARS, STEMS, type Branch, type Bureau, type MainStar, type Mutagen, type Stem } from "../src/keys.ts";

const mod = (n: number, m: number) => ((n % m) + m) % m;

export interface ReferenceChart {
  lifeBranch: Branch;
  bodyBranch: Branch;
  bureau: Bureau;
  yearStem: Stem;
  stems: Stem[];
  stars: Record<MainStar, Branch>;
  mutagens: Partial<Record<MainStar | string, Mutagen>>;
  decadeStart: Record<Branch, number>;
}

/** The birth year's four transformations (default school), in the order 禄 权 科 忌. */
const SI_HUA: Record<Stem, [string, string, string, string]> = {
  jia: ["lian_zhen", "po_jun", "wu_qu", "tai_yang"],
  yi: ["tian_ji", "tian_liang", "zi_wei", "tai_yin"],
  bing: ["tian_tong", "tian_ji", "wen_chang", "lian_zhen"],
  ding: ["tai_yin", "tian_tong", "tian_ji", "ju_men"],
  wu: ["tan_lang", "tai_yin", "you_bi", "tian_ji"],
  ji: ["wu_qu", "tan_lang", "tian_liang", "wen_qu"],
  geng: ["tai_yang", "wu_qu", "tai_yin", "tian_tong"],
  xin: ["ju_men", "tai_yang", "wen_qu", "wen_chang"],
  ren: ["tian_liang", "zi_wei", "zuo_fu", "wu_qu"],
  gui: ["po_jun", "ju_men", "tai_yin", "tan_lang"]
};

const BUREAU_OF_ELEMENT: Record<string, Bureau> = { 水: "water2", 木: "wood3", 金: "metal4", 土: "earth5", 火: "fire6" };
const BUREAU_N: Record<Bureau, number> = { water2: 2, wood3: 3, metal4: 4, earth5: 5, fire6: 6 };

const GAN_ZH = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
const ZHI_ZH = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];

/** solar date YYYY-MM-DD and two-hour index (0 早子 … 12 晚子, which counts as the next day's 子). */
export function reference(date: string, hour: number, calcAs: "male" | "female"): ReferenceChart {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  let solar = Solar.fromYmd(y, m, d);
  if (hour === 12) solar = solar.next(1);
  const lunar = solar.getLunar();
  const hourBranch = hour === 12 ? 0 : hour;

  // Leap month: days 1–15 count as the month it repeats, day 16 onward as the next month.
  let month = Math.abs(lunar.getMonth());
  if (lunar.getMonth() < 0 && lunar.getDay() > 15) month = month === 12 ? 1 : month + 1;
  const day = lunar.getDay();

  const yearStem = STEMS[GAN_ZH.indexOf(lunar.getYearGan())]!;
  const yearStemIndex = STEMS.indexOf(yearStem);

  // 寅 is the first month's palace; Life counts back by the hour, Body forward.
  const life = mod(2 + (month - 1) - hourBranch, 12);
  const body = mod(2 + (month - 1) + hourBranch, 12);

  // 五虎遁: the stem of the 寅 palace from the year stem; stems then run forward with the branches.
  const yinStem = [2, 4, 6, 8, 0][yearStemIndex % 5]!;
  const stems = BRANCHES.map((_, b) => STEMS[mod(yinStem + mod(b - 2, 12), 10)]!);

  // Bureau: the 纳音 element of the Life palace's stem and branch.
  const nayin = LunarUtil.NAYIN[`${GAN_ZH[STEMS.indexOf(stems[life]!)]}${ZHI_ZH[life]}`]!;
  const bureau = BUREAU_OF_ELEMENT[nayin.slice(-1)]!;
  const n = BUREAU_N[bureau];

  // Zi Wei: smallest k ≥ 0 with (day + k) divisible by n; count q from 寅; odd k steps back, even k forward.
  let k = 0;
  while ((day + k) % n !== 0) k++;
  const q = (day + k) / n;
  const ziwei = mod(2 + (q - 1) + (k % 2 === 1 ? -k : k), 12);
  const tianfu = mod(4 - ziwei, 12);

  const at: Record<MainStar, number> = {
    zi_wei: ziwei, tian_ji: ziwei - 1, tai_yang: ziwei - 3, wu_qu: ziwei - 4, tian_tong: ziwei - 5, lian_zhen: ziwei - 8,
    tian_fu: tianfu, tai_yin: tianfu + 1, tan_lang: tianfu + 2, ju_men: tianfu + 3, tian_xiang: tianfu + 4,
    tian_liang: tianfu + 5, qi_sha: tianfu + 6, po_jun: tianfu + 10
  };
  const stars = Object.fromEntries(MAIN_STARS.map((s) => [s, BRANCHES[mod(at[s], 12)]!])) as Record<MainStar, Branch>;

  const mutagens: ReferenceChart["mutagens"] = {};
  (["lu", "quan", "ke", "ji"] as const).forEach((mu, i) => (mutagens[SI_HUA[yearStem][i]!] = mu));

  // Ten-year periods: start at the bureau's number in Life; yang-year men and yin-year women go forward.
  const forward = (yearStemIndex % 2 === 0) === (calcAs === "male");
  const decadeStart = Object.fromEntries(BRANCHES.map((b, i) => [b, n + 10 * mod(forward ? i - life : life - i, 12)])) as Record<Branch, number>;

  return { lifeBranch: BRANCHES[life]!, bodyBranch: BRANCHES[body]!, bureau, yearStem, stems, stars, mutagens, decadeStart };
}

export { BUREAUS };
