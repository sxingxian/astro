import type { Ymd } from "./calendar.ts";

/**
 * Pattern numbers (owner, 20 Dec; made to match the owner's methods sheet on 22 Dec). The sheet starts from a draw's
 * 1st, 2nd and 3rd prizes; Astro starts from the person's own dates instead (no draw results, decision of 16 Dec):
 * the birth day and month (DDMM), the birth year (YYYY) and today's day and month (DDMM), in that order.
 * - +5 mirror: each digit plus 5, last digit kept (6172 → 1627).
 * - 9-complement: each digit taken from 9 (6172 → 3827).
 * - Triangle heart: fold the 4 digits to a triangle (6172 → 789 → 57 → 2); the heart is the middle of row 2,
 *   both of row 3 and the tip (8572).
 * - 12-digit triangle: the three starting numbers in a row, folded to 4 digits (6172 4876 6371 → 0887).
 * Only numbers that change each day get a bonus: the 12-digit triangle, and the mirror, complement and heart of
 * today's day and month. The birth-only ones never change, so they show in the portal's workings only.
 * People see only "One of today's pattern numbers" in a pick's reasons.
 */
// Order is stored: bit i of a mark's methods is PATTERN_METHODS[i] (bits 0–2 were heart, mirror, opposite before 22 Dec).
export const PATTERN_METHODS = ["triangle12", "mirror", "complement", "triangleHeart"] as const;
export type PatternMethod = (typeof PATTERN_METHODS)[number];
/** Names used before 22 Dec, still found in saved learning and the weekly counts. */
export const LEGACY_METHODS: Readonly<Record<string, PatternMethod>> = { heart: "triangle12", opposite: "complement" };

export const PATTERN_STARTS = ["birthDayMonth", "birthYear", "today"] as const;
export type PatternStart = (typeof PATTERN_STARTS)[number];

export interface PatternStartNumbers {
  value: string;
  mirror: string;
  complement: string;
  triangleHeart: string;
  /** The triangle, the 4 digits first, down to the tip. */
  rows: number[][];
}

export interface Patterns extends Record<PatternMethod, string> {
  starts: Record<PatternStart, PatternStartNumbers>;
  /** The 12-digit triangle, the 12 starting digits first, down to 4. */
  rows: number[][];
}

const two = (n: number) => String(n).padStart(2, "0");
const digitsOf = (s: string) => [...s].map(Number);
const join = (d: readonly number[]) => d.join("");

/** Adds each neighbouring pair (keeping the last digit) until `to` digits are left; every row, top to bottom. */
export function fold(digits: readonly number[], to = 4): number[][] {
  const rows = [[...digits]];
  while (rows.at(-1)!.length > to) {
    const r = rows.at(-1)!;
    rows.push(r.slice(1).map((d, i) => (r[i]! + d) % 10));
  }
  return rows;
}

/** The three methods worked on one 4-digit number. */
export function startNumbers(value: string): PatternStartNumbers {
  if (!/^\d{4}$/.test(value)) throw new RangeError("a starting number has 4 digits");
  const d = digitsOf(value);
  const rows = fold(d, 1);
  return {
    value,
    mirror: join(d.map((x) => (x + 5) % 10)),
    complement: join(d.map((x) => 9 - x)),
    triangleHeart: join([rows[1]![1]!, ...rows[2]!, rows[3]![0]!]),
    rows
  };
}

/** The sheet's methods on three starting numbers, as a draw's 1st, 2nd and 3rd prizes would be used. */
export function patternsFrom(a: string, b: string, c: string): Patterns {
  const starts = { birthDayMonth: startNumbers(a), birthYear: startNumbers(b), today: startNumbers(c) };
  const rows = fold(digitsOf(a + b + c));
  const t = starts.today;
  return { triangle12: join(rows.at(-1)!), mirror: t.mirror, complement: t.complement, triangleHeart: t.triangleHeart, starts, rows };
}

export const patternNumbers = (birth: Ymd, day: Ymd): Patterns =>
  patternsFrom(`${two(birth.d)}${two(birth.m)}`, String(birth.y).padStart(4, "0"), `${two(day.d)}${two(day.m)}`);
