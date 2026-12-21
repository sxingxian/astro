// Patterns (格局): classic named star configurations, found from the saved chart alone (no engine). The rules follow
// 《紫微斗数全书》 卷三 and the common 格局 catalogues; where schools differ the comment says which reading Astro takes.
import { BRANCHES, type AuxStar, type Branch, type MainStar, type Mutagen } from "./keys.ts";
import type { ZiweiChart } from "./chart.ts";

export const PATTERNS = [
  // Favourable (吉格)
  "zi_fu_tong_gong", "jun_chen_qing_hui", "fu_xiang_chao_yuan", "ji_yue_tong_liang", "sha_po_lang",
  "ri_yue_bing_ming", "ri_zhao_lei_men", "yue_lang_tian_men", "ming_zhu_chu_hai", "ju_ri_tong_gong",
  "shi_zhong_yin_yu", "qi_sha_chao_dou", "ying_xing_ru_miao", "xiong_su_chao_yuan", "shou_xing_ru_miao",
  "yang_liang_chang_lu", "wen_gui_wen_hua", "zuo_you_tong_gong", "zuo_gui_xiang_gui", "tian_yi_gong_ming",
  "lu_ma_jiao_chi", "shuang_lu_chao_yuan", "san_qi_jia_hui", "quan_lu_xun_feng", "ke_quan_lu_jia",
  "huo_tan", "ling_tan", "ji_xiang_li_ming", "zi_fu_jia_ming", "fu_gong_wen_xing",
  // Worth knowing (needs care; written as what to watch, never as doom)
  "yang_tuo_jia_ji", "huo_ling_jia_ming", "kong_jie_jia_ming", "xing_qiu_jia_yin", "ma_tou_dai_jian",
  "ju_feng_si_sha", "ri_yue_fan_bei", "ming_wu_zheng_yao", "lu_feng_chong_po", "liang_ma_piao_dang"
] as const;
export type PatternKey = (typeof PATTERNS)[number];

export const PATTERN_ZH: Record<PatternKey, string> = {
  zi_fu_tong_gong: "紫府同宫", jun_chen_qing_hui: "君臣庆会", fu_xiang_chao_yuan: "府相朝垣", ji_yue_tong_liang: "机月同梁",
  sha_po_lang: "杀破狼", ri_yue_bing_ming: "日月并明", ri_zhao_lei_men: "日照雷门", yue_lang_tian_men: "月朗天门",
  ming_zhu_chu_hai: "明珠出海", ju_ri_tong_gong: "巨日同宫", shi_zhong_yin_yu: "石中隐玉", qi_sha_chao_dou: "七杀朝斗",
  ying_xing_ru_miao: "英星入庙", xiong_su_chao_yuan: "雄宿朝垣", shou_xing_ru_miao: "寿星入庙", yang_liang_chang_lu: "阳梁昌禄",
  wen_gui_wen_hua: "文桂文华", zuo_you_tong_gong: "左右同宫", zuo_gui_xiang_gui: "坐贵向贵", tian_yi_gong_ming: "天乙拱命",
  lu_ma_jiao_chi: "禄马交驰", shuang_lu_chao_yuan: "双禄朝垣", san_qi_jia_hui: "三奇加会", quan_lu_xun_feng: "权禄巡逢",
  ke_quan_lu_jia: "科权禄夹", huo_tan: "火贪格", ling_tan: "铃贪格", ji_xiang_li_ming: "极向离明",
  zi_fu_jia_ming: "紫府夹命", fu_gong_wen_xing: "辅拱文星",
  yang_tuo_jia_ji: "羊陀夹忌", huo_ling_jia_ming: "火铃夹命", kong_jie_jia_ming: "劫空夹命", xing_qiu_jia_yin: "刑囚夹印",
  ma_tou_dai_jian: "马头带箭", ju_feng_si_sha: "巨逢四煞", ri_yue_fan_bei: "日月反背", ming_wu_zheng_yao: "命无正曜",
  lu_feng_chong_po: "禄逢冲破", liang_ma_piao_dang: "梁马飘荡"
};

/** The ten that need care. 马头带箭 is here by kind but the classics read it favourably: success won through effort. */
export const WORTH_KNOWING: ReadonlySet<PatternKey> = new Set(PATTERNS.slice(30));

/** What can soften a favourable pattern: the six harsh stars and the birth year's 化忌. */
export type Softener = "qing_yang" | "tuo_luo" | "huo_xing" | "ling_xing" | "di_kong" | "di_jie" | "hua_ji";
const HARSH = ["qing_yang", "tuo_luo", "huo_xing", "ling_xing", "di_kong", "di_jie"] as const;

export interface FoundPattern {
  key: PatternKey;
  kind: "favourable" | "worth";
  /** The palaces that make the pattern, life palace first when it takes part. Lit on the chart. */
  palaces: Branch[];
  /** Favourable patterns only: what sits in the pattern's own palaces and softens it (破格). Empty: it holds in full. */
  softenedBy: Softener[];
}

type Any = MainStar | AuxStar;

/**
 * Every pattern in the chart, in catalogue order. A pattern that a larger one contains is left out (权禄巡逢 inside
 * 三奇加会). A favourable pattern is softened when a harsh star or 化忌 sits in one of the palaces it lights (the life
 * palace included): the classics also weigh harsh stars across the whole 三方四正, but nearly every chart has one
 * there, so Astro counts only those inside the pattern. 火贪/铃贪 are not softened by their own 火星/铃星.
 */
export function findPatterns(chart: ZiweiChart): FoundPattern[] {
  const ix = (b: Branch) => BRANCHES.indexOf(b);
  const br = (i: number) => BRANCHES[((i % 12) + 12) % 12]!;
  const pal = (b: Branch) => chart.palaces[ix(b)]!;
  const L = ix(chart.lifeBranch);
  const life = chart.lifeBranch;
  const trine = [br(L), br(L + 4), br(L + 8), br(L + 6)];
  const flank = [br(L - 1), br(L + 1)];
  const has = (b: Branch, s: Any) => pal(b).main.some((x) => x.star === s) || pal(b).aux.some((x) => x.star === s);
  const where = (s: Any): Branch | null => BRANCHES.find((b) => has(b, s)) ?? null;
  const brightOf = (s: MainStar) => {
    const b = where(s);
    return b ? pal(b).main.find((x) => x.star === s)!.brightness : null;
  };
  const mutaAt = (m: Mutagen): Branch[] =>
    BRANCHES.filter((b) => [...pal(b).main, ...pal(b).aux].some((x) => x.mutagen === m));
  const mainOnly = (b: Branch) => pal(b).main.map((x) => x.star);
  const inTrine = (b: Branch | null) => b !== null && trine.includes(b);
  const flanked = (a: Branch | null, c: Branch | null) => a !== null && c !== null && a !== c && flank.includes(a) && flank.includes(c);
  const lifeHas = (...s: Any[]) => s.every((x) => has(life, x));
  const bright = (s: MainStar) => brightOf(s) === "miao" || brightOf(s) === "wang";
  const dim = (s: MainStar) => brightOf(s) === "bu" || brightOf(s) === "xian";
  const luAt = [...new Set([...(where("lu_cun") ? [where("lu_cun")!] : []), ...mutaAt("lu")])];

  const found = new Map<PatternKey, Branch[]>();
  const add = (k: PatternKey, ok: boolean, palaces: (Branch | null)[]) => {
    if (!ok) return;
    const list = [...new Set(palaces.filter((b): b is Branch => b !== null))];
    list.sort((a, b) => (a === life ? -1 : b === life ? 1 : 0));
    found.set(k, list);
  };
  const W = where;

  // ---- Favourable
  add("zi_fu_tong_gong", lifeHas("zi_wei", "tian_fu"), [life]);
  add("jun_chen_qing_hui", lifeHas("zi_wei") && inTrine(W("zuo_fu")) && inTrine(W("you_bi")), [life, W("zuo_fu"), W("you_bi")]);
  // 天府 in 官禄 and 天相 in 财帛, both facing the life palace (朝垣); neither sits in it.
  add("fu_xiang_chao_yuan", W("tian_fu") === br(L + 4) && W("tian_xiang") === br(L + 8), [life, W("tian_fu"), W("tian_xiang")]);
  add("ji_yue_tong_liang",
    (["tian_ji", "tai_yin", "tian_tong", "tian_liang"] as const).every((s) => inTrine(W(s))) &&
    mainOnly(life).some((s) => ["tian_ji", "tai_yin", "tian_tong", "tian_liang"].includes(s)),
    [life, W("tian_ji"), W("tai_yin"), W("tian_tong"), W("tian_liang")]);
  add("sha_po_lang", mainOnly(life).some((s) => s === "qi_sha" || s === "po_jun" || s === "tan_lang"), [life, W("qi_sha"), W("po_jun"), W("tan_lang")]);
  add("ri_yue_bing_ming", W("tai_yang") !== W("tai_yin") && inTrine(W("tai_yang")) && inTrine(W("tai_yin")) && bright("tai_yang") && bright("tai_yin"),
    [life, W("tai_yang"), W("tai_yin")]);
  add("ri_zhao_lei_men", life === "mao" && lifeHas("tai_yang"), [life]);
  add("yue_lang_tian_men", life === "hai" && lifeHas("tai_yin"), [life]);
  add("ming_zhu_chu_hai", life === "wei" && mainOnly(life).length === 0 && W("tai_yang") === "mao" && W("tai_yin") === "hai", [life, "mao", "hai"]);
  // At 寅 only: at 申 the sun is setting, and the classics do not count it.
  add("ju_ri_tong_gong", life === "yin" && lifeHas("ju_men", "tai_yang"), [life]);
  add("shi_zhong_yin_yu", (life === "zi" || life === "wu") && mainOnly(life).join() === "ju_men", [life]);
  add("qi_sha_chao_dou", ["yin", "shen", "zi", "wu"].includes(life) && mainOnly(life).join() === "qi_sha", [life, W("zi_wei")]);
  add("ying_xing_ru_miao", (life === "zi" || life === "wu") && lifeHas("po_jun"), [life]);
  add("xiong_su_chao_yuan", (life === "yin" || life === "shen") && mainOnly(life).join() === "lian_zhen", [life]);
  add("shou_xing_ru_miao", life === "wu" && lifeHas("tian_liang"), [life]);
  add("yang_liang_chang_lu", inTrine(W("tai_yang")) && inTrine(W("tian_liang")) && inTrine(W("wen_chang")) && luAt.some((b) => inTrine(b)),
    [life, W("tai_yang"), W("tian_liang"), W("wen_chang"), ...luAt.filter((b) => inTrine(b))]);
  add("wen_gui_wen_hua", lifeHas("wen_chang", "wen_qu"), [life]);
  add("zuo_you_tong_gong", lifeHas("zuo_fu", "you_bi"), [life]);
  const opp = br(L + 6);
  add("zuo_gui_xiang_gui", (has(life, "tian_kui") && has(opp, "tian_yue")) || (has(life, "tian_yue") && has(opp, "tian_kui")), [life, opp]);
  add("tian_yi_gong_ming", inTrine(W("tian_kui")) && inTrine(W("tian_yue")) && W("tian_kui") !== life && W("tian_yue") !== life,
    [life, W("tian_kui"), W("tian_yue")]);
  const ma = W("tian_ma");
  add("lu_ma_jiao_chi", ma !== null && inTrine(ma) && luAt.includes(ma), [life, ma]);
  add("shuang_lu_chao_yuan", inTrine(W("lu_cun")) && mutaAt("lu").some((b) => inTrine(b)), [life, W("lu_cun"), ...mutaAt("lu").filter((b) => inTrine(b))]);
  const tri = (m: Mutagen) => mutaAt(m).filter((b) => inTrine(b));
  add("san_qi_jia_hui", tri("lu").length > 0 && tri("quan").length > 0 && tri("ke").length > 0, [life, ...tri("lu"), ...tri("quan"), ...tri("ke")]);
  add("quan_lu_xun_feng", !found.has("san_qi_jia_hui") && tri("lu").length > 0 && tri("quan").length > 0, [life, ...tri("lu"), ...tri("quan")]);
  const [f0, f1] = flank as [Branch, Branch];
  const fm = (b: Branch) => (["lu", "quan", "ke"] as Mutagen[]).filter((m) => mutaAt(m).includes(b));
  add("ke_quan_lu_jia", fm(f0).length > 0 && fm(f1).length > 0 && new Set([...fm(f0), ...fm(f1)]).size >= 2, [life, f0, f1]);
  const same = (a: Any, c: Any) => W(a) !== null && W(a) === W(c);
  add("huo_tan", same("tan_lang", "huo_xing") && inTrine(W("tan_lang")), [life, W("tan_lang")]);
  add("ling_tan", same("tan_lang", "ling_xing") && inTrine(W("tan_lang")), [life, W("tan_lang")]);
  add("ji_xiang_li_ming", life === "wu" && lifeHas("zi_wei"), [life]);
  add("zi_fu_jia_ming", flanked(W("zi_wei"), W("tian_fu")), [life, W("zi_wei"), W("tian_fu")]);
  const lifeWen = lifeHas("wen_chang") || lifeHas("wen_qu");
  const fu = (["zuo_fu", "you_bi"] as const).map(W).filter((b) => inTrine(b) && b !== life);
  add("fu_gong_wen_xing", lifeWen && !found.has("wen_gui_wen_hua") && fu.length > 0, [life, ...fu]);

  // ---- Worth knowing
  add("yang_tuo_jia_ji", mutaAt("ji").includes(life) && flanked(W("qing_yang"), W("tuo_luo")), [life, W("qing_yang"), W("tuo_luo")]);
  add("huo_ling_jia_ming", flanked(W("huo_xing"), W("ling_xing")), [life, W("huo_xing"), W("ling_xing")]);
  add("kong_jie_jia_ming", flanked(W("di_kong"), W("di_jie")), [life, W("di_kong"), W("di_jie")]);
  add("xing_qiu_jia_yin", lifeHas("lian_zhen", "tian_xiang", "qing_yang"), [life]);
  add("ma_tou_dai_jian", life === "wu" && lifeHas("qing_yang"), [life]);
  add("ju_feng_si_sha", lifeHas("ju_men") && (["qing_yang", "tuo_luo", "huo_xing", "ling_xing"] as const).some((s) => has(life, s)), [life]);
  add("ri_yue_fan_bei", dim("tai_yang") && dim("tai_yin") && (inTrine(W("tai_yang")) || inTrine(W("tai_yin"))), [life, W("tai_yang"), W("tai_yin")]);
  add("ming_wu_zheng_yao", mainOnly(life).length === 0, [life, opp]);
  const lifeLu = has(life, "lu_cun") || mutaAt("lu").includes(life);
  const breaks = [life, opp].filter((b) => has(b, "di_kong") || has(b, "di_jie") || mutaAt("ji").includes(b));
  add("lu_feng_chong_po", lifeLu && breaks.length > 0, [life, ...breaks]);
  add("liang_ma_piao_dang", lifeHas("tian_liang", "tian_ma"), [life]);

  return PATTERNS.filter((k) => found.has(k)).map((key) => {
    const palaces = found.get(key)!;
    if (WORTH_KNOWING.has(key)) return { key, kind: "worth", palaces, softenedBy: [] };
    const soft = new Set<Softener>();
    for (const b of palaces) {
      for (const s of HARSH) if (has(b, s) && !((key === "huo_tan" && s === "huo_xing") || (key === "ling_tan" && s === "ling_xing"))) soft.add(s);
      if (mutaAt("ji").includes(b)) soft.add("hua_ji");
    }
    return { key, kind: "favourable", palaces, softenedBy: [...soft].sort((a, b) => SOFT_ORDER.indexOf(a) - SOFT_ORDER.indexOf(b)) };
  });
}

const SOFT_ORDER: Softener[] = ["qing_yang", "tuo_luo", "huo_xing", "ling_xing", "di_kong", "di_jie", "hua_ji"];
