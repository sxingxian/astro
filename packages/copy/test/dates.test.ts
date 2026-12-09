import { describe, expect, it } from "vitest";
import { formatDate, formatMonth, weekdayOf } from "../src/dates.ts";

// One way to show a date everywhere (owner, 28 Nov): "01 Jan 2016". Built by hand, so no browser or language
// setting can change it (en-GB alone would write "1 Jan" in places and "Sept" for September).

describe("formatDate()", () => {
  it("writes a calendar day as DD Mon YYYY", () => {
    expect(formatDate("2016-01-01")).toBe("01 Jan 2016");
    expect(formatDate("2026-09-07")).toBe("07 Sep 2026");
    expect(formatDate("2026-11-28")).toBe("28 Nov 2026");
  });

  it("reads a moment in the given time zone", () => {
    const lateUtc = new Date("2026-11-28T20:30:00Z"); // already the 29th in Singapore
    expect(formatDate(lateUtc, "UTC")).toBe("28 Nov 2026");
    expect(formatDate(lateUtc, "Asia/Singapore")).toBe("29 Nov 2026");
    expect(formatDate("2026-11-28T20:30:00.000Z", "Asia/Singapore")).toBe("29 Nov 2026");
  });

  it("shows nothing for a missing or broken date, rather than 'Invalid Date'", () => {
    expect(formatDate("")).toBe("");
    expect(formatDate("not a date")).toBe("");
    expect(formatDate(new Date(Number.NaN))).toBe("");
  });

  it("falls back to UTC for an unknown time zone", () => {
    expect(formatDate(new Date("2026-11-28T20:30:00Z"), "Not/AZone")).toBe("28 Nov 2026");
  });
});

describe("weekdayOf()", () => {
  it("names the day of the week in the given time zone", () => {
    const lateUtc = new Date("2026-11-28T20:30:00Z");
    expect(weekdayOf(lateUtc, "UTC")).toBe("Saturday");
    expect(weekdayOf(lateUtc, "Asia/Singapore")).toBe("Sunday");
    expect(weekdayOf(lateUtc, "UTC", "en", true)).toBe("Sat");
    expect(weekdayOf(lateUtc, "UTC", "zh", true)).toBe("周六");
  });
});

describe("formatMonth()", () => {
  it("shows a month as formatDate does, and nothing for a broken one", () => {
    expect(formatMonth("2026-11")).toBe("Nov 2026");
    expect(formatMonth("2026-01")).toBe("Jan 2026");
    expect(formatMonth("nope")).toBe("");
  });
});

describe("Chinese dates", () => {
  it("writes days, weekdays and months the Chinese way", () => {
    expect(formatDate("2026-12-01", "UTC", "zh")).toBe("2026年12月1日");
    expect(formatDate(new Date("2026-11-28T20:30:00Z"), "Asia/Singapore", "zh")).toBe("2026年11月29日");
    expect(weekdayOf(new Date("2026-11-28T20:30:00Z"), "Asia/Singapore", "zh")).toBe("星期日");
    expect(formatMonth("2026-09", "zh")).toBe("2026年9月");
    expect(formatDate("not a date", "UTC", "zh")).toBe("");
  });
});
