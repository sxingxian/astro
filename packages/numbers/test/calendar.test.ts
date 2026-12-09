import { Lunar, Solar } from "lunar-typescript";
import { describe, expect, it } from "vitest";
import { BRANCHES, MAX_YEAR, MIN_YEAR, STEMS, addDays, dayBranchIndex, dayStemIndex, lunarNewYear, lunarYear, parseYmd, weekday } from "../src/calendar.ts";

describe("calendar", () => {
  it("parses only real dates in the supported years", () => {
    expect(parseYmd("2026-12-09")).toEqual({ y: 2026, m: 12, d: 9 });
    expect(parseYmd("2024-02-29")).toEqual({ y: 2024, m: 2, d: 29 });
    for (const bad of ["2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "1899-12-31", `${MAX_YEAR + 1}-01-01`, "26-12-09", "2026-12-9", "", "2026-12-09T00:00"]) {
      expect(parseYmd(bad), bad).toBeNull();
    }
    expect(parseYmd(`${MIN_YEAR}-01-01`)).not.toBeNull();
    expect(parseYmd(`${MAX_YEAR}-12-31`)).not.toBeNull();
  });

  it("gives the same day stem and branch as lunar-typescript, 1900 to 2100", () => {
    let day = { y: 1900, m: 1, d: 1 };
    let checked = 0;
    while (day.y <= 2100) {
      const lunar = Solar.fromYmd(day.y, day.m, day.d).getLunar();
      expect(STEMS[dayStemIndex(day)], `${day.y}-${day.m}-${day.d}`).toBe(lunar.getDayGan());
      expect(BRANCHES[dayBranchIndex(day)], `${day.y}-${day.m}-${day.d}`).toBe(lunar.getDayZhi());
      day = addDays(day, 7);
      checked++;
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it("knows the weekday", () => {
    expect(weekday({ y: 2026, m: 12, d: 9 })).toBe(3); // Wednesday
    expect(weekday({ y: 2026, m: 12, d: 13 })).toBe(0); // Sunday
  });

  it("has Lunar New Year for every supported year, matching lunar-typescript and the seasons table", () => {
    for (let y = MIN_YEAR; y <= MAX_YEAR + 1; y++) {
      const s = Lunar.fromYmd(y, 1, 1).getSolar();
      expect(lunarNewYear(y), String(y)).toEqual({ y, m: s.getMonth(), d: s.getDay() });
    }
    // The same dates as packages/draw/src/seasons.ts.
    expect(lunarNewYear(2027)).toEqual({ y: 2027, m: 2, d: 6 });
    expect(lunarNewYear(2035)).toEqual({ y: 2035, m: 2, d: 8 });
  });

  it("changes the lunar year at Lunar New Year, not on 1 January or at Li Chun", () => {
    expect(lunarYear({ y: 1990, m: 1, d: 26 })).toBe(1989); // LNY 1990 was 27 Jan
    expect(lunarYear({ y: 1990, m: 1, d: 27 })).toBe(1990);
    expect(lunarYear({ y: 2027, m: 2, d: 5 })).toBe(2026); // after Li Chun (4 Feb), before LNY
    expect(lunarYear({ y: 2027, m: 2, d: 6 })).toBe(2027);
  });
});
