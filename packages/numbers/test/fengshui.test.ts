import { describe, expect, it } from "vitest";
import { feederOf, kuaNumber } from "../src/fengshui.ts";

describe("Kua number", () => {
  it("uses the traditional formula on both sides of 2000", () => {
    expect(kuaNumber({ y: 1990, m: 5, d: 14 }, "male")).toBe(1); // 10 − 9
    expect(kuaNumber({ y: 1990, m: 5, d: 14 }, "female")).toBe(8); // 5 + 9 = 14 → 5 → 8
    expect(kuaNumber({ y: 2000, m: 6, d: 1 }, "male")).toBe(9); // 9 − 0
    expect(kuaNumber({ y: 2000, m: 6, d: 1 }, "female")).toBe(6); // 6 + 0
    expect(kuaNumber({ y: 2005, m: 6, d: 1 }, "male")).toBe(4); // 9 − 5
    expect(kuaNumber({ y: 2005, m: 6, d: 1 }, "female")).toBe(2); // 6 + 5 = 11 → 2
  });

  it("turns Kua 5 into 2 for male and 8 for female", () => {
    expect(kuaNumber({ y: 1995, m: 6, d: 1 }, "male")).toBe(2); // 10 − 5 = 5
    expect(kuaNumber({ y: 1990, m: 6, d: 1 }, "female")).toBe(8); // 5 + 9 → 5
  });

  it("uses the lunar year, so a January birth before Lunar New Year counts as the year before", () => {
    // LNY 1990 was 27 Jan, so 20 Jan 1990 belongs to 1989: s = 8 + 9 = 17 → 8.
    expect(kuaNumber({ y: 1990, m: 1, d: 20 }, "male")).toBe(2); // 10 − 8
    expect(kuaNumber({ y: 1990, m: 1, d: 20 }, "female")).toBe(4); // 5 + 8 = 13 → 4
  });

  it("never gives 0 or 5", () => {
    for (let y = 1900; y <= 2100; y++) {
      for (const c of ["male", "female"] as const) expect([1, 2, 3, 4, 6, 7, 8, 9]).toContain(kuaNumber({ y, m: 7, d: 1 }, c));
    }
  });

  it("knows which element feeds which", () => {
    expect(feederOf("water")).toBe("metal");
    expect(feederOf("wood")).toBe("water");
  });
});
