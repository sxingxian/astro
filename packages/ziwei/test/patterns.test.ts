import { describe, expect, it } from "vitest";
import golden from "./golden.json" with { type: "json" };
import { castChart } from "../src/engine.ts";
import { findPatterns, PATTERNS, PATTERN_ZH, WORTH_KNOWING, type CalcAs, type PatternKey, type ZiweiChart } from "../src/index.ts";

const cases = (golden as unknown as { chart: ZiweiChart }[]).map((c) => c.chart);
const short = (c: ZiweiChart) => findPatterns(c).map((p) => `${PATTERN_ZH[p.key]} ${p.palaces.join(" ")}${p.softenedBy.length ? ` / ${p.softenedBy.join(" ")}` : ""}`);

/** One birth moment per pattern (date, hour, sex), found by searching 6,000 charts. */
const EXAMPLES: [PatternKey, string, number, CalcAs][] = [
  ["zi_fu_tong_gong", "1978-07-01", 4, "female"],
  ["jun_chen_qing_hui", "1993-05-13", 10, "female"],
  ["fu_xiang_chao_yuan", "1975-08-10", 1, "female"],
  ["ji_yue_tong_liang", "2015-01-17", 2, "male"],
  ["sha_po_lang", "1971-09-07", 5, "male"],
  ["ri_yue_bing_ming", "1962-10-21", 7, "female"],
  ["ri_zhao_lei_men", "1962-10-21", 7, "female"],
  ["yue_lang_tian_men", "1990-04-08", 5, "male"],
  ["ming_zhu_chu_hai", "2012-07-27", 12, "male"],
  ["ju_ri_tong_gong", "2004-12-05", 9, "female"],
  ["shi_zhong_yin_yu", "1950-01-01", 0, "female"],
  ["qi_sha_chao_dou", "1970-08-26", 12, "female"],
  ["ying_xing_ru_miao", "2008-01-10", 1, "male"],
  ["xiong_su_chao_yuan", "1968-08-02", 0, "female"],
  ["shou_xing_ru_miao", "2017-09-24", 3, "female"],
  ["yang_liang_chang_lu", "1962-10-21", 7, "female"],
  ["wen_gui_wen_hua", "1995-11-05", 9, "female"],
  ["zuo_you_tong_gong", "1993-05-13", 10, "female"],
  ["zuo_gui_xiang_gui", "2018-12-20", 11, "female"],
  ["tian_yi_gong_ming", "1957-11-06", 5, "female"],
  ["lu_ma_jiao_chi", "1984-06-26", 12, "male"],
  ["shuang_lu_chao_yuan", "1962-10-21", 7, "female"],
  ["san_qi_jia_hui", "2017-12-08", 5, "male"],
  ["quan_lu_xun_feng", "1999-02-23", 3, "female"],
  ["ke_quan_lu_jia", "2014-01-05", 9, "female"],
  ["huo_tan", "2012-12-24", 3, "male"],
  ["ling_tan", "1956-10-25", 12, "male"],
  ["ji_xiang_li_ming", "2019-03-07", 9, "male"],
  ["zi_fu_jia_ming", "1953-12-04", 9, "male"],
  ["fu_gong_wen_xing", "1997-04-15", 6, "male"],
  ["yang_tuo_jia_ji", "2004-12-05", 9, "female"],
  ["huo_ling_jia_ming", "2018-12-20", 11, "female"],
  ["kong_jie_jia_ming", "1957-11-06", 5, "female"],
  ["xing_qiu_jia_yin", "1992-02-16", 2, "female"],
  ["ma_tou_dai_jian", "1966-09-23", 3, "male"],
  ["ju_feng_si_sha", "1966-09-23", 3, "male"],
  ["ri_yue_fan_bei", "2006-03-02", 4, "female"],
  ["ming_wu_zheng_yao", "1975-08-10", 1, "female"],
  ["lu_feng_chong_po", "1993-05-13", 10, "female"],
  ["liang_ma_piao_dang", "1991-04-20", 11, "female"],
];

describe("patterns (格局)", () => {
  it("names 40 patterns, 30 favourable and 10 worth knowing", () => {
    expect(PATTERNS).toHaveLength(40);
    expect(new Set(PATTERNS).size).toBe(40);
    expect(WORTH_KNOWING.size).toBe(10);
    expect(new Set(Object.values(PATTERN_ZH)).size).toBe(40);
  });

  // Checked by hand against the classical conditions (see patterns.ts), 21 Dec 2026.
  it("finds the right patterns in four reference charts", () => {
    expect(short(cases[0]!)).toEqual([]);
    expect(short(cases[1]!)).toEqual(["日月并明 hai mao / di_kong di_jie", "月朗天门 hai / di_kong di_jie"]);
    expect(short(cases[2]!)).toEqual([
      "府相朝垣 wu xu yin / huo_xing ling_xing", "禄马交驰 wu yin / huo_xing", "双禄朝垣 wu yin xu / huo_xing ling_xing", "极向离明 wu"
    ]);
    expect(short(cases[3]!)).toEqual(["机月同梁 zi chen shen / hua_ji", "日月反背 zi xu chen"]);
  });

  it("finds each pattern in a real birth moment that has it", () => {
    expect(EXAMPLES.map((e) => e[0])).toEqual([...PATTERNS]);
    for (const [key, date, hour, calcAs] of EXAMPLES) {
      expect(findPatterns(castChart(date, hour, calcAs)).map((p) => p.key), key).toContain(key);
    }
  }, 60_000);

  it("keeps its shape across 400 charts", () => {
    const d0 = Date.UTC(1950, 0, 1);
    for (let i = 0; i < 400; i++) {
      const date = new Date(d0 + ((i * 7919) % 27000) * 86_400_000).toISOString().slice(0, 10);
      const chart = castChart(date, (i * 5) % 13, i % 2 ? "male" : "female");
      const found = findPatterns(chart);
      const keys = found.map((p) => p.key);
      for (const p of found) {
        expect(p.palaces[0]).toBe(chart.lifeBranch);
        expect(new Set(p.palaces).size).toBe(p.palaces.length);
        expect(p.kind).toBe(WORTH_KNOWING.has(p.key) ? "worth" : "favourable");
        if (p.kind === "worth") expect(p.softenedBy).toEqual([]);
      }
      expect(keys).toEqual(PATTERNS.filter((k) => keys.includes(k)));
      expect(keys.includes("quan_lu_xun_feng") && keys.includes("san_qi_jia_hui")).toBe(false);
      expect(keys.includes("fu_gong_wen_xing") && keys.includes("wen_gui_wen_hua")).toBe(false);
    }
  }, 60_000);
});
