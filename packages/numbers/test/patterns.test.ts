import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONAL_WEIGHTS, fold, LEGACY_METHODS, parseYmd, PATTERN_METHODS, PATTERN_STARTS, patternNumbers, patternsFrom, personalNumbers, readPersonalPoints, startNumbers, DEFAULT_PERSONAL_POINTS } from "../src/index.ts";

const ymd = (s: string) => parseYmd(s)!;

describe("pattern numbers", () => {
  it("matches every number on the owner's methods sheet (1st, 2nd and 3rd prizes 6172, 4876, 6371)", () => {
    const p = patternsFrom("6172", "4876", "6371");
    const each = PATTERN_STARTS.map((k) => p.starts[k]);
    expect(each.map((s) => s.mirror)).toEqual(["1627", "9321", "1826"]);
    expect(each.map((s) => s.complement)).toEqual(["3827", "5123", "3628"]);
    expect(each.map((s) => s.triangleHeart)).toEqual(["8572", "5785", "0987"]);
    expect(p.triangle12).toBe("0887");
    expect(p.starts.birthDayMonth.rows).toEqual([[6, 1, 7, 2], [7, 8, 9], [5, 7], [2]]);
  });

  it("starts from the birth day and month, the birth year and today's day and month", () => {
    const p = patternNumbers(ymd("1990-05-14"), ymd("2026-12-20"));
    expect(PATTERN_STARTS.map((k) => p.starts[k].value)).toEqual(["1405", "1990", "2012"]);
    expect(p.starts.birthDayMonth).toMatchObject({ mirror: "6950", complement: "8594", triangleHeart: "4998" });
    expect(p.starts.birthYear).toMatchObject({ mirror: "6445", complement: "8009", triangleHeart: "8875" });
    // Today's three, and the 12-digit triangle: the four that get a bonus.
    expect(p).toMatchObject({ triangle12: "1091", mirror: "7567", complement: "7987", triangleHeart: "1347" });
    expect(p.rows[0]).toEqual([1, 4, 0, 5, 1, 9, 9, 0, 2, 0, 1, 2]);
    expect(p.rows).toHaveLength(9);
  });

  it("keeps leading zeros", () => {
    const p = patternNumbers(ymd("2001-01-05"), ymd("2027-03-01"));
    expect(p.starts.birthDayMonth.value).toBe("0501");
    expect(p.starts.today).toMatchObject({ value: "0103", mirror: "5658", complement: "9896", triangleHeart: "1246" });
  });

  it("folds by adding neighbours and keeping the last digit", () => {
    expect(fold([9, 9, 9, 9, 9])).toEqual([[9, 9, 9, 9, 9], [8, 8, 8, 8]]);
    expect(fold([1, 2, 3, 4])).toEqual([[1, 2, 3, 4]]);
    expect(fold([1, 2, 3, 4], 1)).toEqual([[1, 2, 3, 4], [3, 5, 7], [8, 2], [0]]);
  });

  it("changes today's numbers every day and keeps the birth ones", () => {
    const a = patternNumbers(ymd("1990-05-14"), ymd("2026-12-20"));
    const b = patternNumbers(ymd("1990-05-14"), ymd("2026-12-21"));
    expect(b.triangle12).not.toBe(a.triangle12);
    expect(b.mirror).not.toBe(a.mirror);
    expect(b.starts.birthYear).toEqual(a.starts.birthYear);
  });

  it("keeps saved marks meaning the same method: old bits 0–2 were heart (the 12-digit triangle), mirror, opposite", () => {
    expect(["heart", "mirror", "opposite"].map((m) => LEGACY_METHODS[m] ?? m)).toEqual(PATTERN_METHODS.slice(0, 3));
  });

  it("refuses a starting number that isn't 4 digits", () => {
    expect(() => startNumbers("123")).toThrow(RangeError);
  });
});

describe("pattern bonus", () => {
  const args = { userId: "u1", profile: { birth: "1990-05-14", calculateAs: "male" as const, expression: null, sounds: true }, today: "2026-12-20", key: "test-secret" };
  const off = { ...DEFAULT_PERSONAL_WEIGHTS, patternTriangle12: 0, patternMirror: 0, patternComplement: 0, patternTriangleHeart: 0 };

  it("adds nothing with the pattern points at 0", async () => {
    const r = await personalNumbers({ ...args, weights: off });
    expect(r.fourDigit.every((p) => p.pattern === undefined)).toBe(true);
  });

  it("lifts today's heart into the top 5 on some days, saying how many points it got", async () => {
    // 2 Jan 2027: the 12-digit triangle is 9686; with the default 2 points it ranks first.
    const r = await personalNumbers({ ...args, today: "2027-01-02" });
    expect(r.fourDigit.find((p) => p.value === "9686")?.pattern).toBe(2);
  });

  it("follows learning within its cap, and never goes below 0", async () => {
    const day = { ...args, today: "2027-01-02" };
    const up = await personalNumbers({ ...day, weights: { ...DEFAULT_PERSONAL_WEIGHTS, patternLearn: 1 }, learn: { triangle12: 50 } });
    expect(up.fourDigit.find((p) => p.value === "9686")?.pattern).toBe(3);
    const down = await personalNumbers({ ...day, weights: { ...DEFAULT_PERSONAL_WEIGHTS, patternTriangle12: 1, patternLearn: 5 }, learn: { triangle12: -5 } });
    expect(down.fourDigit.every((p) => p.pattern === undefined)).toBe(true);
  });

  it("refuses learning that isn't whole points", async () => {
    await expect(personalNumbers({ ...args, learn: { mirror: 0.5 } })).rejects.toThrow(RangeError);
  });

  it("reads older published points with the pattern defaults, and refuses negatives", () => {
    const old = Object.fromEntries(Object.entries(DEFAULT_PERSONAL_POINTS).filter(([k]) => !k.startsWith("pattern") && k !== "taste"));
    expect(readPersonalPoints(old)).toMatchObject({ taste: 3, patternTriangle12: 2, patternMirror: 2, patternComplement: 2, patternTriangleHeart: 2, patternLearn: 2 });
    // Saved before 22 Dec under the old names: the heart was the 12-digit triangle, the opposite the complement.
    const renamed = { ...old, patternHeart: 4, patternMirror: 1, patternOpposite: 0, patternLearn: 3 };
    expect(readPersonalPoints(renamed)).toMatchObject({ patternTriangle12: 4, patternMirror: 1, patternComplement: 0, patternTriangleHeart: 2, patternLearn: 3 });
    expect(() => readPersonalPoints({ ...DEFAULT_PERSONAL_POINTS, patternMirror: -1 })).toThrow(RangeError);
  });
});
