import { describe, expect, it } from "vitest";
import { dateNumbers, personalFree, personalFreeNumbers, personalNumbers } from "../src/index.ts";

// The spec's worked examples (docs/spec/2026-12-09-numbers-design.md §4, §4b), made with the test key. If these
// change, every person's numbers change: bump ALGO_VERSION and say so in the spec.
const KEY = "test-secret";
const PROFILE = { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true } as const;

describe("golden: the spec's worked example", () => {
  it("gives the same numbers as the spec for born 14 May 1990, male, on 9 Dec 2026", async () => {
    const r = await personalNumbers({ userId: "u_123", profile: PROFILE, today: "2026-12-09", key: KEY });
    expect(r.core).toMatchObject({ lifePath: 11, personalYear: 2, personalMonth: 5, personalDay: 5, kua: 1, kuaElement: "water", dayStem: "丁", dayElement: "fire" });
    expect(r.digits.map((d) => d.score)).toEqual([0, 2, 5, 0, -1, 5, 4, 1, 2, 3]);
    expect(r.luckyDigits).toEqual([2, 5, 6, 9]);
    expect(r.numberOfTheDay).toBe(5);
    expect(r.week.map((w) => w.number)).toEqual([6, 16, 26, 9, 19, 2, 12]);
    expect(r.fourDigit.map((x) => [x.value, x.resonance])).toEqual([["5252", 100], ["5226", 87], ["2556", 87], ["5582", 87], ["6122", 83]]);
    expect(r.sets.map((s) => [s.main.join(" "), s.extra, s.resonance])).toEqual([
      ["2 5 25 29 32 47", 15, 100],
      ["2 14 15 26 45 47", 29, 90],
      ["2 16 18 32 35 45", 5, 83],
      ["15 24 32 40 41 42", 2, 78],
      ["9 20 32 34 40 45", 11, 65],
    ]);
    // 4: Metal feeds Water (+2), but sounds like "death" (−3).
    expect(r.digits[4]!.why).toEqual([["kuaFeeder", 2], ["sounds", -3]]);
  });

  it("gives the spec's next day", async () => {
    const r = await personalNumbers({ userId: "u_123", profile: PROFILE, today: "2026-12-10", key: KEY });
    expect(r.fourDigit.map((x) => x.value)).toEqual(["2266", "6126", "9626", "2668", "6689"]);
  });

  it("free shows the number of the day and nothing else", async () => {
    const r = await personalNumbers({ userId: "u_123", profile: PROFILE, today: "2026-12-09", key: KEY });
    expect(personalFree(r)).toEqual({ version: "v1", date: "2026-12-09", numberOfTheDay: 5, personalDay: 5 });
  });

  it("the light free view always matches the full one", async () => {
    for (let u = 0; u < 40; u++) {
      const profile = { birth: `${1945 + u}-${String(1 + (u % 12)).padStart(2, "0")}-${String(1 + ((u * 5) % 28)).padStart(2, "0")}`, calculateAs: u % 2 ? "male" : "female", expression: u % 4 ? null : 7, sounds: u % 3 !== 0 } as const;
      for (const today of ["2026-01-01", "2026-06-15", "2026-12-09", "2027-02-05"]) {
        const full = await personalNumbers({ userId: `u${u}`, profile, today, key: KEY });
        expect(personalFreeNumbers({ profile, today })).toEqual(personalFree(full));
      }
    }
  });
});

describe("golden: numbers for the date (spec §4b table)", () => {
  const table: [string, number, string, string, number, string, string, number][] = [
    ["2026-12-09", 4, "mercury", "丁巳", 22, "8789 7897 2875 5882 4288", "2 16 32 38 42 44", 47],
    ["2026-12-10", 5, "jupiter", "戊午", 5, "0255 5135 5151 3558 2552", "1 5 23 33 41 45", 32],
    ["2026-12-11", 6, "venus", "己未", 6, "7566 2616 3606 5856 6560", "6 23 28 33 42 46", 15],
    ["2026-12-12", 7, "saturn", "庚申", 7, "9889 8891 8799 8098 8909", "8 9 26 37 39 44", 17],
    ["2026-12-13", 8, "sun", "辛酉", 8, "1988 9889 1819 8983 8081", "18 19 31 36 44 45", 8],
    ["2026-12-14", 9, "moon", "壬戌", 9, "1919 1899 9659 6996 6199", "1 9 15 28 32 36", 18],
    ["2026-12-15", 1, "mars", "癸亥", 19, "6116 1196 1981 9191 2161", "10 13 18 19 37 46", 1],
  ];
  for (const [date, ud, planet, pillar, n, four, set1, extra] of table) {
    it(date, async () => {
      const r = await dateNumbers({ date, key: KEY });
      expect([r.universalDay, r.planetName, r.stem + r.branch, r.numberOfTheDay]).toEqual([ud, planet, pillar, n]);
      expect(r.fourDigit.map((x) => x.value).join(" ")).toBe(four);
      expect([r.sets[0]!.main.join(" "), r.sets[0]!.extra]).toEqual([set1, extra]);
    });
  }
});
