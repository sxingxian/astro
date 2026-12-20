import { describe, expect, it } from "vitest";
import { DEFAULT_PERSONAL_WEIGHTS, fold, parseYmd, patternNumbers, personalNumbers, readPersonalPoints, DEFAULT_PERSONAL_POINTS } from "../src/index.ts";

const ymd = (s: string) => parseYmd(s)!;

describe("pattern numbers", () => {
  it("folds the birth date and today into the heart, its mirror and its opposite", () => {
    const p = patternNumbers(ymd("1990-05-14"), ymd("2026-12-20"));
    expect(p).toMatchObject({ birth: "8719", heart: "1091", mirror: "6546", opposite: "8908" });
    expect(p.rows[0]).toEqual([1, 4, 0, 5, 1, 9, 9, 0, 2, 0, 1, 2]);
    expect(p.rows).toHaveLength(9);
    expect(p.rows.at(-1)).toEqual([1, 0, 9, 1]);
  });

  it("folds by adding neighbours and keeping the last digit", () => {
    expect(fold([9, 9, 9, 9, 9])).toEqual([[9, 9, 9, 9, 9], [8, 8, 8, 8]]);
    expect(fold([1, 2, 3, 4])).toEqual([[1, 2, 3, 4]]);
  });

  it("changes every day and keeps the birth number", () => {
    const a = patternNumbers(ymd("1990-05-14"), ymd("2026-12-20"));
    const b = patternNumbers(ymd("1990-05-14"), ymd("2026-12-21"));
    expect(b.heart).not.toBe(a.heart);
    expect(b.birth).toBe(a.birth);
  });
});

describe("pattern bonus", () => {
  const args = { userId: "u1", profile: { birth: "1990-05-14", calculateAs: "male" as const, expression: null, sounds: true }, today: "2026-12-20", key: "test-secret" };
  const off = { ...DEFAULT_PERSONAL_WEIGHTS, patternHeart: 0, patternMirror: 0, patternOpposite: 0 };

  it("adds nothing with the pattern points at 0", async () => {
    const r = await personalNumbers({ ...args, weights: off });
    expect(r.fourDigit.every((p) => p.pattern === undefined)).toBe(true);
  });

  it("lifts today's heart into the top 5 on some days, saying how many points it got", async () => {
    // 2 Jan 2027: the heart is 9686; with the default 2 points it ranks first.
    const r = await personalNumbers({ ...args, today: "2027-01-02" });
    expect(r.fourDigit.find((p) => p.value === "9686")?.pattern).toBe(2);
  });

  it("follows learning within its cap, and never goes below 0", async () => {
    const day = { ...args, today: "2027-01-02" };
    const up = await personalNumbers({ ...day, weights: { ...DEFAULT_PERSONAL_WEIGHTS, patternLearn: 1 }, learn: { heart: 50 } });
    expect(up.fourDigit.find((p) => p.value === "9686")?.pattern).toBe(3);
    const down = await personalNumbers({ ...day, weights: { ...DEFAULT_PERSONAL_WEIGHTS, patternHeart: 1, patternLearn: 5 }, learn: { heart: -5 } });
    expect(down.fourDigit.every((p) => p.pattern === undefined)).toBe(true);
  });

  it("refuses learning that isn't whole points", async () => {
    await expect(personalNumbers({ ...args, learn: { mirror: 0.5 } })).rejects.toThrow(RangeError);
  });

  it("reads older published points with the pattern defaults, and refuses negatives", () => {
    const old = Object.fromEntries(Object.entries(DEFAULT_PERSONAL_POINTS).filter(([k]) => !k.startsWith("pattern") && k !== "taste"));
    expect(readPersonalPoints(old)).toMatchObject({ taste: 3, patternHeart: 2, patternMirror: 2, patternOpposite: 2, patternLearn: 2 });
    expect(() => readPersonalPoints({ ...DEFAULT_PERSONAL_POINTS, patternMirror: -1 })).toThrow(RangeError);
  });
});
