import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chartProblems, isChart, MAX_CHART_JSON, type ZiweiChart } from "../src/chart.ts";

const golden = JSON.parse(readFileSync(new URL("./golden.json", import.meta.url), "utf8")) as { chart: ZiweiChart }[];
const good = () => structuredClone(golden[0]!.chart) as ZiweiChart & Record<string, unknown>;
const TODAY = "2026-12-09";

describe("chartProblems (the server's check of a chart sent by a browser)", () => {
  it("accepts a real chart", () => {
    expect(chartProblems(good(), TODAY)).toEqual([]);
    expect(isChart(good(), TODAY)).toBe(true);
  });

  it("refuses anything that isn't a chart object", () => {
    for (const x of [null, 1, "chart", [], [good()]]) expect(isChart(x, TODAY)).toBe(false);
  });

  it("refuses extra or missing keys, at the top and inside", () => {
    expect(isChart({ ...good(), note: "hi" }, TODAY)).toBe(false);
    const missing: Record<string, unknown> = good();
    delete missing.bureau;
    expect(isChart(missing, TODAY)).toBe(false);
    const c = good();
    (c.palaces[0] as unknown as Record<string, unknown>).name = "x";
    expect(isChart(c, TODAY)).toBe(false);
    const s = good();
    (s.palaces[1]!.main[0] as unknown as Record<string, unknown>).text = "<script>";
    expect(isChart(s, TODAY)).toBe(false);
  });

  it("refuses a __proto__ key from JSON", () => {
    const parsed = JSON.parse(JSON.stringify(good()).replace('"v":1', '"__proto__":{"x":1},"v":1')) as unknown;
    expect(isChart(parsed, TODAY)).toBe(false);
  });

  it("refuses unknown stars, a main star twice or missing, and a transformation twice", () => {
    const a = good();
    a.palaces[0]!.main.push({ star: "made_up" as never, brightness: null, mutagen: null });
    expect(chartProblems(a, TODAY)).toContain("palace 0: unknown star");
    const b = good();
    b.palaces[0]!.main.push({ ...b.palaces[1]!.main[0]! });
    expect(chartProblems(b, TODAY)).toContain("each main star once");
    const c = good();
    c.palaces[1]!.main = [];
    expect(chartProblems(c, TODAY)).toContain("each main star once");
    const d = good();
    d.palaces[1]!.main[0]!.mutagen = "lu";
    expect(chartProblems(d, TODAY)).toContain("each transformation once");
  });

  it("refuses palaces out of order or a wrong Body palace", () => {
    const a = good();
    [a.palaces[0], a.palaces[1]] = [a.palaces[1]!, a.palaces[0]!];
    expect(isChart(a, TODAY)).toBe(false);
    const b = good();
    b.palaces[0]!.palace = "life";
    expect(isChart(b, TODAY)).toBe(false);
    const c = good();
    c.palaces[5]!.body = true;
    expect(chartProblems(c, TODAY)).toContain("palace 5: body");
  });

  it("refuses wrong rules, a future or impossible date, and odd decades", () => {
    expect(isChart({ ...good(), rules: "li-chun" }, TODAY)).toBe(false);
    expect(isChart({ ...good(), solarDate: "2026-12-10" }, TODAY)).toBe(false);
    expect(isChart({ ...good(), solarDate: "1992-02-30" }, TODAY)).toBe(false);
    const d = good();
    d.palaces[0]!.decade = [5, 14];
    expect(isChart(d, TODAY)).toBe(false);
    expect(isChart({ ...good(), hour: 13 }, TODAY)).toBe(false);
  });

  it("refuses an oversized chart before looking further", () => {
    const big = good();
    big.engine = "iztro@1.0.0" + " ".repeat(MAX_CHART_JSON);
    expect(chartProblems(big, TODAY)).toEqual(["too large"]);
  });
});
