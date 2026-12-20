import { readFileSync } from "node:fs";
import { Solar } from "lunar-typescript";
import { describe, expect, it } from "vitest";
import { luckPeriods } from "../src/engine.ts";
import { STEM_ZH, BRANCH_ZH, TEN_GOD_ZH, tenGod, STEMS, type ZiweiChart } from "../src/index.ts";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as { chart: ZiweiChart }[];
const sample = golden[0]!.chart; // 16 Aug 1992, 未 hour, female

describe("十神", () => {
  it("matches lunar-typescript for all 100 pairs", async () => {
    const { LunarUtil } = await import("lunar-typescript");
    for (const d of STEMS) for (const o of STEMS) expect(TEN_GOD_ZH[tenGod(d, o)], `${d} ${o}`).toBe(LunarUtil.SHI_SHEN[STEM_ZH[d] + STEM_ZH[o]]);
  });
});

describe("大运", () => {
  it("runs the mockup chart backwards from 戊申: 丁未 丙午 … from 1995 (age 4)", () => {
    const l = luckPeriods(sample);
    expect(l.forward).toBe(false);
    expect(l.pillars.map((p) => STEM_ZH[p.stem] + BRANCH_ZH[p.branch]).join(" ")).toBe("丁未 丙午 乙巳 甲辰 癸卯 壬寅 辛丑 庚子");
    expect(l.pillars[0]).toMatchObject({ age: 4, year: 1995 });
    expect(l.after).toMatchObject({ years: 2, months: 11 }); // 立秋 was 8.9 days before birth: 2 years 11 months
  });

  it("agrees with lunar-typescript on every golden chart: same pillars, start within 20 days", () => {
    for (const { chart } of golden) {
      const [y, m, d] = chart.solarDate.split("-").map(Number) as [number, number, number];
      const hour = chart.hour === 0 ? 0 : 2 * chart.hour - 1; // the start of the two-hour period, as Astro reads it
      const yun = Solar.fromYmdHms(y, m, d, hour, 0, 0).getLunar().getEightChar().getYun(chart.calcAs === "male" ? 1 : 0);
      const mine = luckPeriods(chart);
      const theirs = yun.getDaYun().slice(1, 9);
      expect(mine.forward, chart.solarDate).toBe(yun.isForward());
      expect(mine.pillars.map((p) => STEM_ZH[p.stem] + BRANCH_ZH[p.branch]), chart.solarDate).toEqual(theirs.map((x) => x.getGanZhi()));
      const days = (a: { years: number; months: number; days: number }) => a.years * 360 + a.months * 30 + a.days;
      const gap = Math.abs(days(mine.after) - days({ years: yun.getStartYear(), months: yun.getStartMonth(), days: yun.getStartDay() }));
      expect(gap, chart.solarDate).toBeLessThanOrEqual(20);
    }
  });
});
