import type { Ymd } from "./calendar.ts";

const MASTER = new Set([11, 22, 33]);

const digitSum = (n: number): number => {
  let s = 0;
  for (const ch of String(Math.abs(Math.trunc(n)))) s += Number(ch);
  return s;
};

/** Adds digits until one is left (0–9). With `keepMaster`, stops at 11, 22 or 33. */
export function reduce(n: number, keepMaster = false): number {
  let v = Math.abs(Math.trunc(n));
  while (v > 9) {
    if (keepMaster && MASTER.has(v)) return v;
    v = digitSum(v);
  }
  return v;
}

/** A number's single digit: master numbers rest on their root (11 → 2). */
export const root = (n: number): number => reduce(n);

/** Sum of all the digits written in a date (2026-12-09 → 2+0+2+6+1+2+0+9). */
const dateDigits = ({ y, m, d }: Ymd): number => digitSum(y) + digitSum(m) + digitSum(d);

export interface CoreNumbers {
  /** May be a master number (11, 22, 33). */
  lifePath: number;
  personalYear: number;
  personalMonth: number;
  personalDay: number;
  /** The birth day of the month, reduced. */
  birthDay: number;
  /** Digits 1–9 that don't appear in the birth date (the Lo Shu grid's empty squares). */
  loShuMissing: number[];
}

export function coreNumbers(birth: Ymd, today: Ymd): CoreNumbers {
  const personalYear = reduce(digitSum(birth.m) + digitSum(birth.d) + digitSum(today.y));
  const personalMonth = reduce(personalYear + today.m);
  const personalDay = reduce(personalMonth + today.d);
  const present = new Set(`${birth.y}${birth.m}${birth.d}`.split("").map(Number));
  return {
    lifePath: reduce(dateDigits(birth), true),
    personalYear,
    personalMonth,
    personalDay,
    birthDay: reduce(birth.d),
    loShuMissing: [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((x) => !present.has(x)),
  };
}

export interface UniversalNumbers {
  universalDay: number;
  universalMonth: number;
  universalYear: number;
  dayOfMonth: number;
}

export function universalNumbers(day: Ymd): UniversalNumbers {
  return {
    universalDay: reduce(dateDigits(day)),
    universalMonth: reduce(digitSum(day.y) + digitSum(day.m)),
    universalYear: reduce(digitSum(day.y)),
    dayOfMonth: reduce(day.d),
  };
}

/**
 * Pythagorean Expression number of a name: A=1 … I=9, J=1 … R=9, S=1 … Z=8, reduced (master numbers kept).
 * Letters outside A–Z (after removing accents) are ignored; returns null when none are left, such as a name
 * written only in Chinese. Meant to run on the person's phone: only the result is sent and stored.
 */
export function expressionNumber(name: string): number | null {
  if (typeof name !== "string") return null;
  const letters = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (!letters) return null;
  let sum = 0;
  for (const ch of letters) sum += ((ch.charCodeAt(0) - 65) % 9) + 1;
  return reduce(sum, true);
}
