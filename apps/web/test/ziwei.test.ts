import { readFileSync } from "node:fs";
import type { StoredBirth, ZiweiChart } from "@astro/ziwei";
import { describe, expect, it } from "vitest";
import { chartFor, hourName, hourRange, localToday, monthNow, yearAhead } from "../src/ziwei/compute";

const golden = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: ZiweiChart }[];
const birth: StoredBirth = { date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 870 }, city: 1880252, calcAs: "female" };

describe("Chart screen maths", () => {
  it("builds the mockup chart from stored details (14:30 Singapore → 未 hour)", () => {
    expect(chartFor(birth)?.chart).toEqual(golden[0]!.chart);
    expect(chartFor({ ...birth, city: 1 })).toBeNull();
    expect(chartFor({ ...birth, date: { calendar: "lunar", year: 2021, month: 4, day: 1, leap: true } })).toBeNull();
  });

  it("finds this lunar month's dates and palace", () => {
    const m = monthNow(golden[0]!.chart, "2026-12-20");
    expect([m.from, m.to]).toEqual(["2026-12-09", "2027-01-07"]);
    expect(m.timing.month.branch).toBe("si"); // Career
  });

  it("reads a year ahead: 2026 丙午 runs through 午, with 丙's transformations and twelve months", () => {
    const { chart } = chartFor(birth)!;
    const y = yearAhead(chart, 2026);
    expect(y.timing.year).toMatchObject({ branch: "wu", stem: "bing", yearBranch: "wu" });
    expect(y.timing.year.mutagens).toEqual({ lu: "tian_tong", quan: "tian_ji", ke: "wen_chang", ji: "lian_zhen" });
    expect(y.months.map((m) => m.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // Each month moves one palace on from the last (流月 go forward through the branches).
    const ix = y.months.map((m) => ["zi", "chou", "yin", "mao", "chen", "si", "wu", "wei", "shen", "you", "xu", "hai"].indexOf(m.branch));
    for (let i = 1; i < 12; i++) expect((ix[i]! - ix[i - 1]! + 12) % 12).toBe(1);
  });

  it("names hours and today's date", () => {
    expect([hourName(7), hourRange(7), hourRange(0), hourRange(12)]).toEqual(["未 Wei", "13:00–15:00", "00:00–01:00", "23:00–24:00"]);
    expect(localToday("Asia/Singapore", new Date("2026-12-09T17:00:00Z"))).toBe("2026-12-10");
  });
});
