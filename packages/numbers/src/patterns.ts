import type { Ymd } from "./calendar.ts";

/**
 * Pattern numbers (owner, 20 Dec): folds of the person's own dates, never of any draw result.
 * - Birth number: the birth date as DDMMYYYY folded to 4 digits (same for life; shown in the portal only, no bonus).
 * - Today's heart: the birth date plus today's DDMM (12 digits) folded to 4 digits.
 * - Mirror: each digit of the heart plus 5 (last digit kept). Opposite: each digit taken from 9.
 * People see only "Today's pattern" in a pick's reasons; the workings are for the portal.
 */
export const PATTERN_METHODS = ["heart", "mirror", "opposite"] as const;
export type PatternMethod = (typeof PATTERN_METHODS)[number];

export interface Patterns {
  birth: string;
  heart: string;
  mirror: string;
  opposite: string;
  /** Every row of today's fold, the 12 starting digits first. */
  rows: number[][];
}

const two = (n: number) => String(n).padStart(2, "0");
const digitsOf = (s: string) => [...s].map(Number);

/** Adds each neighbouring pair (keeping the last digit) until 4 digits are left; every row, top to bottom. */
export function fold(digits: readonly number[]): number[][] {
  const rows = [[...digits]];
  while (rows.at(-1)!.length > 4) {
    const r = rows.at(-1)!;
    rows.push(r.slice(1).map((d, i) => (r[i]! + d) % 10));
  }
  return rows;
}

export function patternNumbers(birth: Ymd, day: Ymd): Patterns {
  const b = digitsOf(`${two(birth.d)}${two(birth.m)}${String(birth.y).padStart(4, "0")}`);
  const rows = fold([...b, ...digitsOf(`${two(day.d)}${two(day.m)}`)]);
  const heart = rows.at(-1)!;
  return {
    birth: fold(b).at(-1)!.join(""),
    heart: heart.join(""),
    mirror: heart.map((d) => (d + 5) % 10).join(""),
    opposite: heart.map((d) => 9 - d).join(""),
    rows
  };
}
