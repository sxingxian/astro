/**
 * What the reference app shows (owner's screenshots, 21 Dec 2026, 三合 view, sun time off), read by hand: every
 * main and helpful star with its brightness, and where 截空 and 旬空 sit. Astro's chart must show exactly this.
 */
import { describe, expect, it } from "vitest";
import { castChart, chartDetail } from "../src/engine.ts";
import { BRANCHES, BRANCH_ZH, BRIGHTNESS_ZH, STAR_ZH, type Branch, type CalcAs } from "../src/keys.ts";

interface Seen {
  name: string;
  date: string;
  hour: number;
  calcAs: CalcAs;
  /** Palace branch (中文) → stars with their brightness, as on the screenshot. */
  stars: Record<string, string>;
  jieKong: string;
  xunKong: string;
}

const SEEN: Seen[] = [
  {
    name: "xueer", date: "2005-06-20", hour: 7, calcAs: "female", jieKong: "午", xunKong: "午",
    stars: {
      巳: "天相得 铃星得", 午: "天梁庙 右弼旺 地劫庙", 未: "廉贞利 七杀庙", 申: "天钺庙 左辅平", 酉: "", 戌: "天同平 火星庙",
      亥: "武曲平 破军平 天马平 文曲旺", 子: "太阳陷 天魁旺", 丑: "天府庙", 寅: "天机得 太阴旺 陀罗陷",
      卯: "紫微旺 贪狼利 禄存庙 文昌利", 辰: "巨门陷 擎羊庙 地空陷"
    }
  },
  {
    name: "stella", date: "1975-01-01", hour: 1, calcAs: "female", jieKong: "申", xunKong: "子",
    stars: {
      寅: "破军得 左辅庙 禄存庙 火星庙", 卯: "擎羊陷", 辰: "廉贞利 天府庙 铃星陷", 巳: "太阴陷 文曲庙", 午: "贪狼旺",
      未: "天同不 巨门不 天钺旺", 申: "武曲得 天相庙 天马庙", 酉: "太阳平 天梁得 文昌庙", 戌: "七杀庙 地空陷", 亥: "天机平",
      子: "紫微平 右弼庙 地劫陷", 丑: "天魁旺 陀罗庙"
    }
  },
  {
    name: "mel", date: "1976-02-12", hour: 3, calcAs: "female", jieKong: "辰", xunKong: "子",
    stars: {
      寅: "七杀庙 天马旺 地劫平", 卯: "天同平", 辰: "武曲庙 左辅庙 陀罗庙", 巳: "太阳旺 禄存庙 火星得", 午: "破军庙 擎羊陷",
      未: "天机陷 文昌利 文曲旺", 申: "紫微旺 天府得 地空庙", 酉: "太阴旺 天钺庙", 戌: "贪狼庙 右弼庙", 亥: "巨门旺 天魁旺",
      子: "廉贞平 天相庙", 丑: "天梁旺 铃星得"
    }
  },
  {
    // A 辛 year: 天魁 in 寅 and 天钺 in 午.
    name: "char", date: "1981-04-07", hour: 4, calcAs: "female", jieKong: "巳", xunKong: "子",
    stars: {
      寅: "贪狼平 天魁庙 铃星庙", 卯: "天机旺 巨门庙 地劫平", 辰: "紫微得 天相得", 巳: "天梁得", 午: "七杀旺 左辅旺 文昌陷 天钺旺",
      未: "地空平 火星利", 申: "廉贞庙 右弼不 文曲得 陀罗陷", 酉: "禄存庙", 戌: "破军旺 擎羊庙", 亥: "天同庙 天马平",
      子: "武曲旺 天府庙", 丑: "太阳不 太阴庙"
    }
  },
  {
    name: "star", date: "1983-03-23", hour: 2, calcAs: "female", jieKong: "丑", xunKong: "子",
    stars: {
      寅: "", 卯: "天府得 天魁庙", 辰: "太阴陷", 巳: "廉贞陷 贪狼陷 左辅平 天钺旺 天马平", 午: "巨门旺 文曲陷", 未: "天相得",
      申: "天同旺 天梁陷 文昌得", 酉: "武曲利 七杀旺 右弼陷 地空庙", 戌: "太阳不", 亥: "火星利 陀罗陷",
      子: "天机庙 禄存庙 铃星陷", 丑: "紫微庙 破军旺 地劫陷 擎羊庙"
    }
  },
  {
    // A 庚 year (天魁 丑, 天钺 未, as the engine has it) and a man.
    name: "tom", date: "1990-06-15", hour: 5, calcAs: "male", jieKong: "未", xunKong: "戌",
    stars: {
      寅: "贪狼平", 卯: "天机旺 巨门庙", 辰: "紫微得 天相得 地劫陷", 巳: "天梁得 文昌庙", 午: "七杀旺 右弼旺 地空庙 火星庙",
      未: "天钺旺 陀罗庙", 申: "廉贞庙 左辅平 禄存庙 天马庙 铃星陷", 酉: "文曲庙 擎羊陷", 戌: "破军旺", 亥: "天同庙",
      子: "武曲旺 天府庙", 丑: "太阳不 太阴庙 天魁旺"
    }
  }
];

const sorted = (s: string) => s.split(" ").filter(Boolean).sort().join(" ");
const zhBranch = (b: Branch) => BRANCH_ZH[b];

describe("the chart matches the reference app", () => {
  for (const seen of SEEN) {
    it(`${seen.name}: every main and helpful star, its palace and its brightness`, () => {
      const chart = castChart(seen.date, seen.hour, seen.calcAs);
      for (const p of chart.palaces) {
        const shown = [...p.main, ...p.aux].map((s) => `${STAR_ZH[s.star]}${s.brightness ? BRIGHTNESS_ZH[s.brightness] : ""}`).join(" ");
        expect(sorted(shown), `${seen.name} ${zhBranch(p.branch)}`).toBe(sorted(seen.stars[zhBranch(p.branch)] ?? ""));
      }
    });

    it(`${seen.name}: one 截空 and one 旬空, where the app puts them`, () => {
      const detail = chartDetail(castChart(seen.date, seen.hour, seen.calcAs))!;
      const where = (k: string) => BRANCHES.filter((_, i) => detail.palaces[i]!.minor.includes(k as never)).map(zhBranch);
      expect(where("jie_kong")).toEqual([seen.jieKong]);
      expect(where("xun_kong")).toEqual([seen.xunKong]);
      expect(where("jie_lu")).toEqual([]);
      expect(where("kong_wang")).toEqual([]);
    });
  }
});
