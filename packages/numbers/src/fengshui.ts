import { type Ymd, lunarYear } from "./calendar.ts";
import { reduce } from "./numerology.ts";

export type Element = "water" | "fire" | "wood" | "metal" | "earth";
export type CalculateAs = "male" | "female";

/** He Tu (河图) digits of each element. */
export const HETU: Record<Element, readonly number[]> = {
  water: [1, 6],
  fire: [2, 7],
  wood: [3, 8],
  metal: [4, 9],
  earth: [5, 0],
};

/** The productive cycle: each element feeds the next. */
export const FEEDS: Record<Element, Element> = { water: "wood", wood: "fire", fire: "earth", earth: "metal", metal: "water" };
/** The controlling cycle. */
export const CONTROLS: Record<Element, Element> = { water: "fire", fire: "metal", metal: "wood", wood: "earth", earth: "water" };

/** The element that feeds `e` (metal feeds water). */
export function feederOf(e: Element): Element {
  for (const k of Object.keys(FEEDS) as Element[]) if (FEEDS[k] === e) return k;
  throw new Error(`no feeder for ${e}`);
}

export const STEM_ELEMENT: readonly Element[] = ["wood", "wood", "fire", "fire", "earth", "earth", "metal", "metal", "water", "water"];
export const BRANCH_ELEMENT: readonly Element[] = ["water", "earth", "wood", "wood", "earth", "fire", "fire", "earth", "metal", "metal", "earth", "water"];

export const KUA_ELEMENT: Record<number, Element> = { 1: "water", 2: "earth", 3: "wood", 4: "wood", 6: "metal", 7: "metal", 8: "earth", 9: "fire" };

/**
 * Kua (命卦) number from the lunar birth year (the year changes at Lunar New Year). Births before 2000:
 * male 10 − s, female 5 + s; from 2000: male 9 − s, female 6 + s, where s is the reduced sum of the year's last two
 * digits. Kua 5 becomes 2 for male and 8 for female.
 */
export function kuaNumber(birth: Ymd, calculateAs: CalculateAs): number {
  const y = lunarYear(birth);
  const s = reduce(y % 100);
  const male = calculateAs === "male";
  let k = y < 2000 ? (male ? 10 - s : 5 + s) : male ? 9 - s : 6 + s;
  k = reduce(k);
  if (k === 0) k = 9;
  if (k === 5) k = male ? 2 : 8;
  return k;
}
