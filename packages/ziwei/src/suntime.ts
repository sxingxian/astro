/**
 * Sun time (真太阳时): the clock time of a birth, corrected to the sun at the birth city.
 *
 * 1. Clock time → UTC, using the city's IANA time zone as it was on that date (Singapore was UTC+7:30 until
 *    31 Dec 1981; summer time where it applied). Browsers and Node carry the full history through Intl.
 * 2. UTC → local mean time by longitude (4 minutes per degree).
 * 3. Plus the equation of time for that date (NOAA's approximation, within about half a minute).
 *
 * The result can fall on the day before or after the clock date (a birth at 00:20 in Singapore is about 23:15 the
 * evening before by the sun), so it returns the date as well as the time.
 */

const MINUTE = 60_000;

/** The zone's offset from UTC, in minutes, at an instant. */
export function zoneOffsetMinutes(timeZone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / MINUTE);
}

/** A wall-clock time in a zone → the UTC instant. A time skipped or repeated by a clock change takes the earlier reading. */
export function wallToUtc(date: string, minutes: number, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d) + minutes * MINUTE;
  // The offsets in force half a day either side cover any single clock change.
  const before = zoneOffsetMinutes(timeZone, wall - 12 * 3_600_000);
  const after = zoneOffsetMinutes(timeZone, wall + 12 * 3_600_000);
  const valid = [before, after]
    .map((o) => wall - o * MINUTE)
    .filter((t) => wall - zoneOffsetMinutes(timeZone, t) * MINUTE === t)
    .sort((a, b) => a - b);
  // A time the clocks skipped: read it with the offset from before the change.
  return valid[0] ?? wall - before * MINUTE;
}

/** Equation of time in minutes (apparent minus mean solar time), NOAA approximation. */
export function equationOfTime(utcMs: number): number {
  const d = new Date(utcMs);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  const leap = new Date(Date.UTC(d.getUTCFullYear(), 1, 29)).getUTCMonth() === 1;
  const dayOfYear = Math.floor((utcMs - start) / 86_400_000) + 1;
  const hour = d.getUTCHours() + d.getUTCMinutes() / 60;
  const g = ((2 * Math.PI) / (leap ? 366 : 365)) * (dayOfYear - 1 + (hour - 12) / 24);
  return 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
}

/** Minutes past midnight → the two-hour period: 0 早子 (00–01), 1 丑 (01–03) … 11 亥 (21–23), 12 晚子 (23–24). */
export function hourIndex(minutes: number): number {
  if (minutes < 60) return 0;
  if (minutes >= 23 * 60) return 12;
  return Math.floor((minutes - 60) / 120) + 1;
}

export interface SunTime {
  /** The solar date after the correction (YYYY-MM-DD). */
  date: string;
  /** Minutes past midnight, sun time, rounded to the minute. */
  minutes: number;
  hour: number;
  /** Within 5 minutes of the edge of a two-hour period: the app suggests checking the birth time. */
  nearEdge: boolean;
  /** The clock's offset from UTC on that date, in minutes (480 for Singapore today, 450 before 1982). */
  zoneOffset: number;
}

/** Clock time at a city → sun time. `minutes` is the clock time in minutes past midnight. */
export function sunTime(date: string, minutes: number, timeZone: string, longitude: number): SunTime {
  const utc = wallToUtc(date, minutes, timeZone);
  const zoneOffset = zoneOffsetMinutes(timeZone, utc);
  const solar = utc + (longitude * 4 + equationOfTime(utc)) * MINUTE;
  const s = new Date(Math.round(solar / MINUTE) * MINUTE);
  const mins = s.getUTCHours() * 60 + s.getUTCMinutes();
  const edges = [0, 60, 180, 300, 420, 540, 660, 780, 900, 1020, 1140, 1260, 1380, 1440];
  return {
    date: s.toISOString().slice(0, 10),
    minutes: mins,
    hour: hourIndex(mins),
    nearEdge: edges.some((e) => Math.abs(mins - e) <= 5),
    zoneOffset
  };
}

export const formatMinutes = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
