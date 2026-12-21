import { PALACES, type ZiweiChart } from "@astro/ziwei";
import { castChart } from "@astro/ziwei/engine";
import { describe, expect, it } from "vitest";
import { birthMutagens, firstSentence, palaceReadings, ziweiLibrary } from "../src/ziwei";

const en = ziweiLibrary("en");
const zh = ziweiLibrary("zh");

describe("Zi Wei full chart reading (命盘分析)", () => {
  it("cuts a meaning to its first sentence, in English and 中文", () => {
    expect(firstSentence("One star. Two stars.")).toBe("One star.");
    expect(firstSentence("A 3.5 rule? Then more.")).toBe("A 3.5 rule?");
    expect(firstSentence("紫微坐命。你很稳重。")).toBe("紫微坐命。");
    expect(firstSentence("No full stop")).toBe("No full stop");
  });

  it("reads all twelve palaces, 命宫 first, with a written meaning for every star group", () => {
    // 40 charts: each cast is slow on CI, and these cover every palace and empty-palace case many times over.
    for (let i = 0; i < 40; i++) {
      const chart: ZiweiChart = castChart(`19${50 + (i % 50)}-${String((i % 12) + 1).padStart(2, "0")}-${String((i % 27) + 1).padStart(2, "0")}`, i % 13, i % 2 ? "male" : "female");
      for (const lib of [en, zh]) {
        const r = palaceReadings(lib, chart);
        expect(r.map((x) => x.palace)).toEqual([...PALACES]);
        for (const x of r) {
          expect(x.stars.length, `${x.palace}`).toBeGreaterThan(0);
          expect(x.stars.length).toBeLessThanOrEqual(2);
          // Every group of one or two main stars has its own text: never the palace's general description.
          expect(x.text).not.toBe(lib.palaces.find((p) => p.palace === x.palace)!.about);
          expect(x.text.startsWith(x.lead)).toBe(true);
          expect(x.lead.length).toBeGreaterThan(10);
        }
      }
      const m = birthMutagens(chart);
      expect(Object.keys(m).sort()).toEqual(["ji", "ke", "lu", "quan"]);
    }
  }, 30_000);
});
