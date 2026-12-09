/**
 * Astro's own keys for everything on a Zi Wei Dou Shu chart. Words for people come from the Zi Wei library
 * (English and 中文); these keys never change once a chart is saved.
 */

/** Earthly branches, 子 first. A palace's position on the chart is its branch. */
export const BRANCHES = ["zi", "chou", "yin", "mao", "chen", "si", "wu", "wei", "shen", "you", "xu", "hai"] as const;
export type Branch = (typeof BRANCHES)[number];
export const BRANCH_ZH: Record<Branch, string> = {
  zi: "子", chou: "丑", yin: "寅", mao: "卯", chen: "辰", si: "巳", wu: "午", wei: "未", shen: "申", you: "酉", xu: "戌", hai: "亥"
};

/** Heavenly stems, 甲 first. */
export const STEMS = ["jia", "yi", "bing", "ding", "wu", "ji", "geng", "xin", "ren", "gui"] as const;
export type Stem = (typeof STEMS)[number];
export const STEM_ZH: Record<Stem, string> = {
  jia: "甲", yi: "乙", bing: "丙", ding: "丁", wu: "戊", ji: "己", geng: "庚", xin: "辛", ren: "壬", gui: "癸"
};

/** The twelve palaces, in their order around the chart from the Life palace (counter-clockwise by branch). */
export const PALACES = [
  "life", "siblings", "partner", "children", "wealth", "health", "travel", "friends", "career", "home", "inner", "parents"
] as const;
export type Palace = (typeof PALACES)[number];
export const PALACE_ZH: Record<Palace, string> = {
  life: "命宫", siblings: "兄弟", partner: "夫妻", children: "子女", wealth: "财帛", health: "疾厄",
  travel: "迁移", friends: "交友", career: "官禄", home: "田宅", inner: "福德", parents: "父母"
};

/** The fourteen main stars. */
export const MAIN_STARS = [
  "zi_wei", "tian_ji", "tai_yang", "wu_qu", "tian_tong", "lian_zhen",
  "tian_fu", "tai_yin", "tan_lang", "ju_men", "tian_xiang", "tian_liang", "qi_sha", "po_jun"
] as const;
export type MainStar = (typeof MAIN_STARS)[number];

/** The fourteen auxiliary stars shown on Astro's chart: six helpful, six difficult, plus 禄存 and 天马. */
export const AUX_STARS = [
  "zuo_fu", "you_bi", "wen_chang", "wen_qu", "tian_kui", "tian_yue",
  "qing_yang", "tuo_luo", "huo_xing", "ling_xing", "di_kong", "di_jie",
  "lu_cun", "tian_ma"
] as const;
export type AuxStar = (typeof AUX_STARS)[number];
export type Star = MainStar | AuxStar;

export const STAR_ZH: Record<Star, string> = {
  zi_wei: "紫微", tian_ji: "天机", tai_yang: "太阳", wu_qu: "武曲", tian_tong: "天同", lian_zhen: "廉贞",
  tian_fu: "天府", tai_yin: "太阴", tan_lang: "贪狼", ju_men: "巨门", tian_xiang: "天相", tian_liang: "天梁",
  qi_sha: "七杀", po_jun: "破军",
  zuo_fu: "左辅", you_bi: "右弼", wen_chang: "文昌", wen_qu: "文曲", tian_kui: "天魁", tian_yue: "天钺",
  qing_yang: "擎羊", tuo_luo: "陀罗", huo_xing: "火星", ling_xing: "铃星", di_kong: "地空", di_jie: "地劫",
  lu_cun: "禄存", tian_ma: "天马"
};

/** Brightness, strongest first: 庙 旺 得 利 平 不 陷. */
export const BRIGHTNESS = ["miao", "wang", "de", "li", "ping", "bu", "xian"] as const;
export type Brightness = (typeof BRIGHTNESS)[number];
export const BRIGHTNESS_ZH: Record<Brightness, string> = { miao: "庙", wang: "旺", de: "得", li: "利", ping: "平", bu: "不", xian: "陷" };

/** The four transformations: 化禄 Abundance, 化权 Power, 化科 Recognition, 化忌 Friction. */
export const MUTAGENS = ["lu", "quan", "ke", "ji"] as const;
export type Mutagen = (typeof MUTAGENS)[number];
export const MUTAGEN_ZH: Record<Mutagen, string> = { lu: "禄", quan: "权", ke: "科", ji: "忌" };

/** The five-element bureau (五行局); the number is the age the first ten-year period starts. */
export const BUREAUS = ["water2", "wood3", "metal4", "earth5", "fire6"] as const;
export type Bureau = (typeof BUREAUS)[number];
export const BUREAU_ZH: Record<Bureau, string> = { water2: "水二局", wood3: "木三局", metal4: "金四局", earth5: "土五局", fire6: "火六局" };
export const BUREAU_NUMBER: Record<Bureau, number> = { water2: 2, wood3: 3, metal4: 4, earth5: 5, fire6: 6 };

export const CALC_AS = ["male", "female"] as const;
export type CalcAs = (typeof CALC_AS)[number];

/** Reverse look-ups from the Chinese names the engine prints. */
const invert = <K extends string>(m: Record<K, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k])) as Record<string, K>;
export const BRANCH_BY_ZH = invert(BRANCH_ZH);
export const STEM_BY_ZH = invert(STEM_ZH);
export const STAR_BY_ZH = invert(STAR_ZH);
export const BRIGHTNESS_BY_ZH = invert(BRIGHTNESS_ZH);
export const MUTAGEN_BY_ZH = invert(MUTAGEN_ZH);
export const BUREAU_BY_ZH = invert(BUREAU_ZH);
/** The engine calls 交友 仆役 and 官禄 sometimes 事业. */
export const PALACE_BY_ZH: Record<string, Palace> = { ...invert(PALACE_ZH), 仆役: "friends", 事业: "career" };
