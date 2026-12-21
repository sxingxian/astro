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

/**
 * The minor stars (杂曜) the detailed chart shows (37 today). 截路 and 空亡 were shown until 21 Dec 2026, when one 截空
 * replaced them to match the reference app; their keys stay so older paid-reading details still read. Shown in
 * Chinese on the chart; short glosses come from the
 * library. 天福, 天月 and 天德 take longer keys so they never read like 天府, 天钺 or the 岁前 spirit 天德.
 */
export const MINOR_STARS = [
  "long_chi", "feng_ge", "tian_xi", "hong_luan", "tai_fu", "feng_gao", "san_tai", "ba_zuo", "en_guang", "tian_gui",
  "yue_de", "tian_de_star", "jie_shen", "nian_jie", "tian_wu", "tian_fu_blessing", "tian_guan", "tian_cai", "tian_shou", "tian_chu",
  "tian_yue_moon", "tian_shi", "tian_shang", "tian_xing", "tian_yao", "xian_chi", "tian_ku", "tian_xu", "yin_sha", "gu_chen",
  "gua_su", "jie_lu", "kong_wang", "xun_kong", "tian_kong", "hua_gai", "fei_lian", "po_sui", "jie_kong"
] as const;
export type MinorStar = (typeof MINOR_STARS)[number];
export const MINOR_ZH: Record<MinorStar, string> = {
  long_chi: "龙池", feng_ge: "凤阁", tian_xi: "天喜", hong_luan: "红鸾", tai_fu: "台辅", feng_gao: "封诰", san_tai: "三台", ba_zuo: "八座",
  en_guang: "恩光", tian_gui: "天贵", yue_de: "月德", tian_de_star: "天德", jie_shen: "解神", nian_jie: "年解", tian_wu: "天巫",
  tian_fu_blessing: "天福", tian_guan: "天官", tian_cai: "天才", tian_shou: "天寿", tian_chu: "天厨", tian_yue_moon: "天月",
  tian_shi: "天使", tian_shang: "天伤", tian_xing: "天刑", tian_yao: "天姚", xian_chi: "咸池", tian_ku: "天哭", tian_xu: "天虚",
  yin_sha: "阴煞", gu_chen: "孤辰", gua_su: "寡宿", jie_lu: "截路", kong_wang: "空亡", xun_kong: "旬空", jie_kong: "截空", tian_kong: "天空",
  hua_gai: "华盖", fei_lian: "蜚廉", po_sui: "破碎"
};

/** The four rings of twelve spirits, each in its own order from where the ring starts. */
export const CHANGSHENG = ["chang_sheng", "mu_yu", "guan_dai", "lin_guan", "di_wang", "shuai", "bing", "si", "mu", "jue", "tai", "yang"] as const;
export const BOSHI = ["bo_shi", "li_shi", "qing_long", "xiao_hao", "jiang_jun", "zou_shu", "fei_lian", "xi_shen", "bing_fu", "da_hao", "fu_bing", "guan_fu"] as const;
export const JIANGQIAN = ["jiang_xing", "pan_an", "sui_yi", "xi_shen", "hua_gai", "jie_sha", "zai_sha", "tian_sha", "zhi_bei", "xian_chi", "yue_sha", "wang_shen"] as const;
export const SUIQIAN = ["sui_jian", "hui_qi", "sang_men", "guan_suo", "guan_fu", "xiao_hao", "sui_po", "long_de", "bai_hu", "tian_de", "diao_ke", "bing_fu"] as const;
export type ChangSheng = (typeof CHANGSHENG)[number];
export type BoShi = (typeof BOSHI)[number];
export type JiangQian = (typeof JIANGQIAN)[number];
export type SuiQian = (typeof SUIQIAN)[number];
export const CHANGSHENG_ZH: Record<ChangSheng, string> = {
  chang_sheng: "长生", mu_yu: "沐浴", guan_dai: "冠带", lin_guan: "临官", di_wang: "帝旺", shuai: "衰", bing: "病", si: "死", mu: "墓", jue: "绝", tai: "胎", yang: "养"
};
export const BOSHI_ZH: Record<BoShi, string> = {
  bo_shi: "博士", li_shi: "力士", qing_long: "青龙", xiao_hao: "小耗", jiang_jun: "将军", zou_shu: "奏书", fei_lian: "飞廉", xi_shen: "喜神", bing_fu: "病符", da_hao: "大耗", fu_bing: "伏兵", guan_fu: "官府"
};
export const JIANGQIAN_ZH: Record<JiangQian, string> = {
  jiang_xing: "将星", pan_an: "攀鞍", sui_yi: "岁驿", xi_shen: "息神", hua_gai: "华盖", jie_sha: "劫煞", zai_sha: "灾煞", tian_sha: "天煞", zhi_bei: "指背", xian_chi: "咸池", yue_sha: "月煞", wang_shen: "亡神"
};
/** The 7th 岁前 spirit is often printed 大耗 (iztro does); Astro shows 岁破 so it isn't confused with 博士's 大耗. */
export const SUIQIAN_ZH: Record<SuiQian, string> = {
  sui_jian: "岁建", hui_qi: "晦气", sang_men: "丧门", guan_suo: "贯索", guan_fu: "官符", xiao_hao: "小耗", sui_po: "岁破", long_de: "龙德", bai_hu: "白虎", tian_de: "天德", diao_ke: "吊客", bing_fu: "病符"
};

/** The direction each branch faces on the chart (正北 at 子, going round like a compass). */
export const DIRECTION_ZH: Record<Branch, string> = {
  zi: "正北", chou: "北偏东", yin: "东偏北", mao: "正东", chen: "东偏南", si: "南偏东", wu: "正南", wei: "南偏西", shen: "西偏南", you: "正西", xu: "西偏北", hai: "北偏西"
};

/** Yang stems (甲丙戊庚壬) mark a yang year; with "calculate as" this gives 阳男, 阴男, 阳女 or 阴女. */
export const isYangStem = (s: Stem) => STEMS.indexOf(s) % 2 === 0;

/**
 * The moving stars a decade (运) or year (流) adds: 禄 羊 陀 魁 钺 昌 曲 马 鸾 喜. Shown as the layer's prefix and
 * this character, e.g. 流禄, 运羊.
 */
export const MOVING_STARS = ["lu", "yang", "tuo", "kui", "yue", "chang", "qu", "ma", "luan", "xi"] as const;
export type MovingStar = (typeof MOVING_STARS)[number];
export const MOVING_ZH: Record<MovingStar, string> = { lu: "禄", yang: "羊", tuo: "陀", kui: "魁", yue: "钺", chang: "昌", qu: "曲", ma: "马", luan: "鸾", xi: "喜" };

/**
 * The 24 pairs of main stars that can share a palace (a palace holds at most two). Checked against the engine on
 * 1,500 charts: these and no others. Each is read as one star group (星系), the 紫微 group's star first.
 */
export const STAR_PAIRS = {
  zi_fu: ["zi_wei", "tian_fu"], zi_xiang: ["zi_wei", "tian_xiang"], zi_sha: ["zi_wei", "qi_sha"], zi_po: ["zi_wei", "po_jun"], zi_tan: ["zi_wei", "tan_lang"],
  ji_yin: ["tian_ji", "tai_yin"], ji_ju: ["tian_ji", "ju_men"], ji_liang: ["tian_ji", "tian_liang"],
  yang_yin: ["tai_yang", "tai_yin"], yang_ju: ["tai_yang", "ju_men"], yang_liang: ["tai_yang", "tian_liang"],
  wu_fu: ["wu_qu", "tian_fu"], wu_xiang: ["wu_qu", "tian_xiang"], wu_sha: ["wu_qu", "qi_sha"], wu_po: ["wu_qu", "po_jun"], wu_tan: ["wu_qu", "tan_lang"],
  tong_yin: ["tian_tong", "tai_yin"], tong_ju: ["tian_tong", "ju_men"], tong_liang: ["tian_tong", "tian_liang"],
  lian_fu: ["lian_zhen", "tian_fu"], lian_xiang: ["lian_zhen", "tian_xiang"], lian_sha: ["lian_zhen", "qi_sha"], lian_po: ["lian_zhen", "po_jun"], lian_tan: ["lian_zhen", "tan_lang"]
} as const satisfies Record<string, readonly [MainStar, MainStar]>;
export type StarPair = keyof typeof STAR_PAIRS;
export const STAR_PAIR_KEYS = Object.keys(STAR_PAIRS) as StarPair[];

/** The pair two main stars make together, in either order; null for any other set of stars. */
export function pairOf(stars: readonly MainStar[]): StarPair | null {
  if (stars.length !== 2) return null;
  return STAR_PAIR_KEYS.find((k) => STAR_PAIRS[k].every((s) => stars.includes(s))) ?? null;
}
