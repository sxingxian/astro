import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { castChart, chartDetail, chartLayers } from "../src/engine.ts";
import { BOSHI, BRANCHES, CHANGSHENG, JIANGQIAN, MINOR_STARS, SUIQIAN, type ZiweiChart } from "../src/index.ts";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as { chart: ZiweiChart }[];
const sample = golden[0]!.chart; // 16 Aug 1992, 未 hour, female: the mockup chart
const at = (d: NonNullable<ReturnType<typeof chartDetail>>, b: (typeof BRANCHES)[number]) => d.palaces[BRANCHES.indexOf(b)]!;

describe("chart detail", () => {
  it("adds the minor stars, spirits, small-limit ages, lords and pillars of the mockup chart", () => {
    const d = chartDetail(sample)!;
    expect(d).not.toBeNull();
    // Life palace 丑 (checked against the mockup boards E1–E5).
    expect(at(d, "chou")).toEqual({
      minor: ["tian_xi", "tai_fu", "yue_de"],
      spirits: { changsheng: "tai", boshi: "fu_bing", jiangqian: "pan_an", suiqian: "xiao_hao" },
      smallLimit: [10, 22, 34, 46, 58, 70, 82, 94, 106, 118]
    });
    // iztro prints the 7th 岁前 spirit as 大耗; Astro keys it as 岁破.
    expect(at(d, "yin").spirits.suiqian).toBe("sui_po");
    // 6 since 21 Dec 2026: the engine's 截路 sat here; the one 截空 of a 壬 year sits in 卯 (reference app).
    expect(at(d, "yin").minor).toHaveLength(6);
    expect(at(d, "mao").minor).toContain("jie_kong");
    expect(at(d, "xu").minor).toContain("xun_kong");
    expect([d.lifeLord, d.bodyLord]).toEqual(["ju_men", "tian_liang"]);
    expect(d.pillars.map((p) => `${p.stem}${p.branch}`)).toEqual(["renshen", "wushen", "jiazi", "xinwei"]);
  });

  it("gives every golden chart twelve palaces of known keys, and each ring once round", () => {
    for (const { chart } of golden) {
      const d = chartDetail(chart);
      expect(d, chart.solarDate).not.toBeNull();
      for (const p of d!.palaces) {
        expect(p.minor.every((s) => (MINOR_STARS as readonly string[]).includes(s))).toBe(true);
        expect(p.minor.length).toBeLessThanOrEqual(11);
        expect(p.smallLimit).toHaveLength(10);
      }
      for (const [ring, keys] of [["changsheng", CHANGSHENG], ["boshi", BOSHI], ["jiangqian", JIANGQIAN], ["suiqian", SUIQIAN]] as const) {
        expect(new Set(d!.palaces.map((p) => p.spirits[ring])).size, ring).toBe(12);
        expect(d!.palaces.every((p) => (keys as readonly string[]).includes(p.spirits[ring]))).toBe(true);
      }
    }
  });

  it("turns the pillars' year at 立春, not at Lunar New Year", () => {
    // 25 Jan 2023: after Lunar New Year (22 Jan, so the chart's year is 癸卯) but before 立春 (4 Feb).
    const c = castChart("2023-01-25", 6, "male");
    expect(`${c.yearStem}${c.yearBranch}`).toBe("guimao");
    expect(`${chartDetail(c)!.pillars[0]!.stem}${chartDetail(c)!.pillars[0]!.branch}`).toBe("renyin");
  });

  it("stays off for a chart the engine wouldn't cast the same way", () => {
    const moved = structuredClone(sample);
    const [a, b] = [moved.palaces[0]!, moved.palaces[1]!];
    [a.main, b.main] = [b.main, a.main];
    expect(chartDetail(moved)).toBeNull();
    expect(chartDetail({ ...sample, solarDate: "not a date" })).toBeNull();
  });
});

describe("decade and year layers", () => {
  it("lays 2026 over the mockup chart: decade 庚戌 at ages 33–42, year 丙午, with their moving stars", () => {
    const { decade, year } = chartLayers(sample, 2026);
    expect(decade).toMatchObject({ branch: "xu", stem: "geng", mutagens: { lu: "tai_yang", quan: "wu_qu", ke: "tai_yin", ji: "tian_tong" } });
    expect(decade!.moving[BRANCHES.indexOf("mao")]).toEqual(["qu"]);
    expect(year).toMatchObject({ branch: "wu", yearBranch: "wu", stem: "bing", mutagens: { lu: "tian_tong", quan: "tian_ji", ke: "wen_chang", ji: "lian_zhen" } });
    expect(year.moving[BRANCHES.indexOf("si")]).toEqual(["lu"]);
    expect(year.moving[BRANCHES.indexOf("wu")]).toEqual(["qu", "yang"]);
    expect(year.moving.flat()).toHaveLength(10);
  });

  it("has no decade before the first ten-year period", () => {
    expect(chartLayers(sample, 1993).decade).toBeNull(); // age 2; the first period starts at 3
    expect(chartLayers(sample, 1994).decade?.branch).toBe("chou");
  });
});
