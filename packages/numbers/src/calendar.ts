import { LNY_FIRST_YEAR, LNY_MMDD } from "./lny-data.ts";

/** A calendar day. Months and days count from 1. */
export interface Ymd {
  y: number;
  m: number;
  d: number;
}

/** The years the engine supports (the Lunar New Year table's range, less its last year). */
export const MIN_YEAR = LNY_FIRST_YEAR;
export const MAX_YEAR = LNY_FIRST_YEAR + LNY_MMDD.length / 4 - 2;

/** Parses "YYYY-MM-DD" into a real calendar day within the supported years, or returns null. */
export function parseYmd(s: string): Ymd | null {
  if (typeof s !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (y < MIN_YEAR || y > MAX_YEAR || m < 1 || m > 12 || d < 1) return null;
  if (d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function formatYmd({ y, m, d }: Ymd): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Julian day number of a Gregorian date. */
export function julianDay({ y, m, d }: Ymd): number {
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

/** The day `n` days after `day` (negative for before). */
export function addDays(day: Ymd, n: number): Ymd {
  const t = new Date(Date.UTC(day.y, day.m - 1, day.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export const STEMS = "甲乙丙丁戊己庚辛壬癸";
export const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";

/** The day's heavenly stem (天干), 0 = 甲. Checked against lunar-typescript in the tests. */
export function dayStemIndex(day: Ymd): number {
  return (julianDay(day) + 9) % 10;
}

/** The day's earthly branch (地支), 0 = 子. Checked against lunar-typescript in the tests. */
export function dayBranchIndex(day: Ymd): number {
  return (julianDay(day) + 1) % 12;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: Ymd): number {
  return (julianDay(day) + 1) % 7;
}

/** Lunar New Year of Gregorian year `y`. */
export function lunarNewYear(y: number): Ymd {
  const i = (y - LNY_FIRST_YEAR) * 4;
  if (i < 0 || i + 4 > LNY_MMDD.length) throw new RangeError(`No Lunar New Year date for ${y}`);
  return { y, m: Number(LNY_MMDD.slice(i, i + 2)), d: Number(LNY_MMDD.slice(i + 2, i + 4)) };
}

/** The lunar (Chinese) year a Gregorian day falls in: the year changes at Lunar New Year. */
export function lunarYear(day: Ymd): number {
  const lny = lunarNewYear(day.y);
  return day.m < lny.m || (day.m === lny.m && day.d < lny.d) ? day.y - 1 : day.y;
}
