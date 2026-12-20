import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chartLayers } from "../src/engine.ts";
import { BRANCHES, flyFrom, laiyin, MUTAGENS, selfMutagens, STEM_MUTAGENS, type ZiweiChart } from "../src/index.ts";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as { chart: ZiweiChart }[];
const sample = golden[0]!.chart; // 16 Aug 1992 (壬申), 未 hour, female

describe("四化 and 飞星", () => {
  it("matches the engine: every golden chart's birth 四化 and its decade and year stems", () => {
    for (const { chart } of golden) {
      for (const m of MUTAGENS) {
        const star = STEM_MUTAGENS[chart.yearStem][m];
        const p = chart.palaces.flatMap((x) => [...x.main, ...x.aux]).find((s) => s.star === star);
        expect(p?.mutagen, `${chart.solarDate} ${m}`).toBe(m);
      }
    }
    for (const y of [1995, 2001, 2008, 2016, 2026, 2033, 2040, 2051, 2062, 2077]) {
      const { decade, year } = chartLayers(sample, y);
      expect(year.mutagens).toEqual(STEM_MUTAGENS[year.stem]);
      if (decade) expect(decade.mutagens).toEqual(STEM_MUTAGENS[decade.stem]);
    }
  });

  it("finds 来因 from 寅 to 亥 only", () => {
    // 壬 year: 子 (壬子) and 寅 (壬寅) both have 壬; 来因 is 寅.
    expect(laiyin(sample)).toBe("yin");
    for (const { chart } of golden) {
      const b = laiyin(chart);
      expect(["zi", "chou"]).not.toContain(b);
      expect(chart.palaces[BRANCHES.indexOf(b)]!.stem).toBe(chart.yearStem);
    }
  });

  it("flies the Life palace's 癸 to 破军 巨门 太阴 贪狼, and finds 自化", () => {
    expect(flyFrom(sample, "chou")).toEqual([
      { mutagen: "lu", star: "po_jun", to: "wei" },
      { mutagen: "quan", star: "ju_men", to: "zi" },
      { mutagen: "ke", star: "tai_yin", to: "xu" },
      { mutagen: "ji", star: "tan_lang", to: "hai" }
    ]);
    // 壬寅 (Parents) holds 天梁, its own stem's 禄.
    expect(selfMutagens(sample, "yin")).toEqual(["lu"]);
    expect(selfMutagens(sample, "chou")).toEqual([]);
  });
});
