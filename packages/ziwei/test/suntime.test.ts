import { describe, expect, it } from "vitest";
import { equationOfTime, hourIndex, sunTime, wallToUtc, zoneOffsetMinutes } from "../src/suntime.ts";

const at = (iso: string) => Date.parse(iso);

describe("hourIndex", () => {
  it("maps minutes to the two-hour periods", () => {
    expect(hourIndex(0)).toBe(0);
    expect(hourIndex(59)).toBe(0);
    expect(hourIndex(60)).toBe(1);
    expect(hourIndex(179)).toBe(1);
    expect(hourIndex(180)).toBe(2);
    expect(hourIndex(13 * 60)).toBe(7);
    expect(hourIndex(22 * 60 + 59)).toBe(11);
    expect(hourIndex(23 * 60)).toBe(12);
    expect(hourIndex(1439)).toBe(12);
  });
});

describe("equation of time", () => {
  it("is within a minute of published values", () => {
    expect(equationOfTime(at("2026-11-03T12:00:00Z"))).toBeCloseTo(16.4, 0);
    expect(equationOfTime(at("2026-02-11T12:00:00Z"))).toBeCloseTo(-14.2, 0);
    expect(Math.abs(equationOfTime(at("2026-04-15T12:00:00Z")))).toBeLessThan(1);
  });
});

describe("time zones through history", () => {
  it("knows Singapore was UTC+7:30 until the end of 1981", () => {
    expect(zoneOffsetMinutes("Asia/Singapore", at("1975-06-01T00:00:00Z"))).toBe(450);
    expect(zoneOffsetMinutes("Asia/Singapore", at("1981-12-31T12:00:00Z"))).toBe(450);
    expect(zoneOffsetMinutes("Asia/Singapore", at("1982-01-01T12:00:00Z"))).toBe(480);
  });

  it("reads a repeated clock time (summer time ending) as the earlier one", () => {
    // New York, 7 Nov 2021: 01:30 happened twice; the first was 05:30 UTC (EDT).
    expect(new Date(wallToUtc("2021-11-07", 90, "America/New_York")).toISOString()).toBe("2021-11-07T05:30:00.000Z");
  });

  it("reads a skipped clock time (summer time starting) with the offset from before", () => {
    // New York, 14 Mar 2021: 02:30 never happened on the clocks.
    expect(new Date(wallToUtc("2021-03-14", 150, "America/New_York")).toISOString()).toBe("2021-03-14T07:30:00.000Z");
  });
});

describe("sunTime", () => {
  it("puts 14:30 in Singapore on 16 Aug 1992 at about 13:21, the 未 hour", () => {
    const s = sunTime("1992-08-16", 14 * 60 + 30, "Asia/Singapore", 103.85);
    expect(s.date).toBe("1992-08-16");
    expect(Math.abs(s.minutes - (13 * 60 + 21))).toBeLessThanOrEqual(1);
    expect(s.hour).toBe(7);
    expect(s.zoneOffset).toBe(480);
  });

  it("uses Singapore's UTC+7:30 before 1982 (half an hour less correction)", () => {
    const s = sunTime("1975-06-01", 12 * 60, "Asia/Singapore", 103.85);
    expect(s.zoneOffset).toBe(450);
    expect(Math.abs(s.minutes - (11 * 60 + 28))).toBeLessThanOrEqual(1);
  });

  it("moves a birth just after midnight to the evening before", () => {
    const s = sunTime("2026-12-09", 20, "Asia/Singapore", 103.85);
    expect(s.date).toBe("2026-12-08");
    expect(s.hour).toBe(12);
  });

  it("removes British Summer Time: 12:00 in London on 1 Jul 1990 is the 巳 hour by the sun", () => {
    const s = sunTime("1990-07-01", 12 * 60, "Europe/London", -0.13);
    expect(s.zoneOffset).toBe(60);
    expect(s.hour).toBe(5);
  });

  it("flags times within five minutes of a period's edge", () => {
    expect(sunTime("1992-08-16", 14 * 60 + 30, "Asia/Singapore", 103.85).nearEdge).toBe(false);
    const edge = sunTime("2026-04-15", 13 * 60 + 3, "Asia/Shanghai", 120);
    expect(edge.nearEdge).toBe(true);
  });
});
