import { BRANCH_ZH, BRANCHES, birthInput, formatMinutes, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { buildChart, chartDetail, chartLayers, lunarToSolar, timing, type Timing } from "@astro/ziwei/engine";
import type { SunTime } from "@astro/ziwei";

/**
 * The browser side of Zi Wei Dou Shu: this file brings the engine (iztro), so only the Chart screen's chunk loads it.
 * Charts are worked out here and nowhere else (too slow for the server's 10 ms).
 */

/** The chart for stored birth details, or null when the date doesn't exist or the city isn't listed. */
export function chartFor(b: StoredBirth): { chart: ZiweiChart; sun: SunTime | null } | null {
  const input = birthInput(b);
  if (!input) return null;
  try {
    return buildChart(input);
  } catch {
    return null;
  }
}

/** The solar date of a birth date, or null when it doesn't exist (a leap month the year doesn't have). */
export function solarOf(date: StoredBirth["date"]): string | null {
  if (date.calendar === "solar") return date.date;
  try {
    return lunarToSolar(date.year, date.month, date.day, date.leap);
  } catch {
    return null;
  }
}

/** Today's date in a time zone (YYYY-MM-DD). */
export function localToday(timeZone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** The timing for today, and the first and last solar days of the lunar month it falls in. */
export function monthNow(chart: ZiweiChart, today: string): { timing: Timing; from: string; to: string } {
  const t = timing(chart, today);
  const { year, month, day, leap } = t.lunar;
  const from = addDays(today, 1 - day);
  let to: string;
  try {
    to = lunarToSolar(year, month, 30, leap);
  } catch {
    to = lunarToSolar(year, month, 29, leap);
  }
  return { timing: t, from, to };
}

/**
 * Year ahead (Part 5): a lunar year's timing (its decade and year layers, read mid-year) and its twelve months, each
 * with the date of its 15th (to open that month's reading) and the palace it runs through. Leap months share their
 * month's palace (the leap-15 rule), so twelve months cover the year.
 */
export function yearAhead(chart: ZiweiChart, year: number): { timing: Timing; months: { month: number; date: string; branch: Timing["month"]["branch"] }[] } {
  const mid = timing(chart, lunarToSolar(year, 6, 15, false));
  const months = Array.from({ length: 12 }, (_, i) => {
    const date = lunarToSolar(year, i + 1, 15, false);
    return { month: i + 1, date, branch: timing(chart, date).month.branch };
  });
  return { timing: mid, months };
}

/** "未 Wei" for a two-hour period (0 早子 … 12 晚子). */
export function hourName(hour: number): string {
  const b = BRANCHES[hour % 12]!;
  return `${BRANCH_ZH[b]} ${b[0]!.toUpperCase()}${b.slice(1)}`;
}

/** "13:00–15:00" for a two-hour period. */
export function hourRange(hour: number): string {
  if (hour === 0) return "00:00–01:00";
  if (hour === 12) return "23:00–24:00";
  return `${formatMinutes((hour * 2 - 1) * 60)}–${formatMinutes((hour * 2 + 1) * 60)}`;
}

/** The day palaces for `count` days from `from` (YYYY-MM-DD), for the daily insight's strip. */
export function dayStrip(chart: ZiweiChart, from: string, count: number): { date: string; branch: Timing["day"]["branch"] }[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i);
    return { date, branch: timing(chart, date).day.branch };
  });
}

/**
 * E6: what a paid reading adds from the detailed chart (minor stars, spirits, the decade's and year's moving stars),
 * worked out here because the server can't run the engine. Null when the engine can't (an older chart): the reading
 * is then written from the chart alone, as before.
 */
export function readingDetail(chart: ZiweiChart, lunarYear: number) {
  try {
    const d = chartDetail(chart);
    if (!d) return null;
    const l = chartLayers(chart, lunarYear);
    return {
      palaces: d.palaces.map((p) => ({ minor: p.minor, spirits: p.spirits })),
      moving: { decade: l.decade?.moving ?? BRANCHES.map(() => []), year: l.year.moving }
    };
  } catch {
    return null;
  }
}
