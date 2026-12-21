import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { castChart, chartDetail, chartLayers } from "../src/engine.ts";
import { BRANCHES, chartProblems, referenceChanges, RULES, withReference, type ZiweiChart } from "../src/index.ts";

/** Three charts exactly as Astro saved them before 21 Dec 2026 (rules without "ref-1"); the second is a 辛 year. */
const saved = JSON.parse(readFileSync(new URL("./saved-before-ref1.json", import.meta.url), "utf8")) as { date: string; hour: number; calcAs: "male" | "female"; chart: ZiweiChart }[];

describe("charts saved under older rules", () => {
  it("are still accepted by the server's check", () => {
    for (const s of saved) expect(chartProblems(s.chart, "2026-12-21")).toEqual([]);
  });

  it("come out identical to a fresh cast once brought up, and bringing up twice changes nothing", () => {
    for (const s of saved) {
      const up = withReference(s.chart);
      expect(up).toEqual(castChart(s.date, s.hour, s.calcAs));
      expect(up.rules).toBe(RULES);
      expect(withReference(up)).toBe(up);
    }
  });

  it("still get the detailed view", () => {
    for (const s of saved) expect(chartDetail(s.chart), s.date).not.toBeNull();
  });

  it("report moved stars only for a 辛 year, and never count a blank mark filled in as a change", () => {
    const [plain, xin] = saved;
    expect(referenceChanges(xin!.chart, withReference(xin!.chart)).moved.sort()).toEqual(["tian_kui", "tian_yue"]);
    expect(referenceChanges(plain!.chart, withReference(plain!.chart)).moved).toEqual([]);
    for (const s of saved) {
      const { brightness } = referenceChanges(s.chart, withReference(s.chart));
      for (const star of brightness) {
        const was = s.chart.palaces.flatMap((p) => [...p.main, ...p.aux]).find((x) => x.star === star);
        expect(was?.brightness, star).not.toBeNull();
      }
    }
  });
});

describe("moving 魁 and 钺", () => {
  it("follow a 辛 decade or year the way the birth chart's do: 魁 in 寅, 钺 in 午", () => {
    const chart = castChart("1992-08-16", 7, "female");
    let checked = 0;
    for (let year = 1993; year <= 2080; year++) {
      const l = chartLayers(chart, year);
      for (const layer of [l.decade, l.year]) {
        if (!layer || layer.stem !== "xin") continue;
        expect(layer.moving[BRANCHES.indexOf("yin")]).toContain("kui");
        expect(layer.moving[BRANCHES.indexOf("wu")]).toContain("yue");
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
