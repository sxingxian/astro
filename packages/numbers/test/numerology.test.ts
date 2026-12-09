import { describe, expect, it } from "vitest";
import { coreNumbers, expressionNumber, reduce, universalNumbers } from "../src/numerology.ts";

describe("numerology", () => {
  it("reduces to one digit, keeping master numbers only when asked", () => {
    expect(reduce(0)).toBe(0);
    expect(reduce(29)).toBe(2);
    expect(reduce(29, true)).toBe(11);
    expect(reduce(1999)).toBe(1);
    expect(reduce(22, true)).toBe(22);
    expect(reduce(22)).toBe(4);
  });

  it("works out the spec's example: born 14 May 1990, on 9 Dec 2026", () => {
    expect(coreNumbers({ y: 1990, m: 5, d: 14 }, { y: 2026, m: 12, d: 9 })).toEqual({
      lifePath: 11,
      personalYear: 2,
      personalMonth: 5,
      personalDay: 5,
      birthDay: 5,
      loShuMissing: [2, 3, 6, 7, 8],
    });
  });

  it("works out the date's own numbers", () => {
    expect(universalNumbers({ y: 2026, m: 12, d: 9 })).toEqual({ universalDay: 4, universalMonth: 4, universalYear: 1, dayOfMonth: 9 });
  });

  it("gives the Pythagorean Expression number of a name", () => {
    expect(expressionNumber("John")).toBe(2); // 1+6+8+5 = 20
    expect(expressionNumber("Zoë Tan")).toBe(expressionNumber("ZOE TAN"));
    expect(expressionNumber("  j-o h'n ")).toBe(2);
    expect(expressionNumber("陈小明")).toBeNull();
    expect(expressionNumber("")).toBeNull();
  });
});
