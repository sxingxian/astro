import { BRANCH_ELEMENT, type Element, FEEDS, CONTROLS, HETU, KUA_ELEMENT, STEM_ELEMENT, feederOf } from "./fengshui.ts";
import { type CoreNumbers, type UniversalNumbers, root } from "./numerology.ts";

/** Why a digit earned points. The app shows each with owner-edited wording (Portal → Text → Numbers). */
export type PersonalReason =
  | "lifePath"
  | "personalDay"
  | "personalYear"
  | "personalMonth"
  | "birthDay"
  | "expression"
  | "kuaOwn"
  | "kuaFeeder"
  | "kuaDrain"
  | "dayFeedsKua"
  | "dayClashesKua"
  | "loShuMissing"
  | "sounds"
  | "taste";

export type DateReason =
  | "universalDay"
  | "weekdayPlanet"
  | "universalMonth"
  | "universalYear"
  | "dayOfMonth"
  | "stemElement"
  | "branchElement"
  | "feedsStem"
  | "sounds";

/** Cantonese sound points per digit (8 prosperity, 9 long life, 6 smooth, 4 avoided). */
export type Sounds = Partial<Record<number, number>>;

export interface PersonalWeights {
  lifePath: number;
  personalDay: number;
  personalYear: number;
  personalMonth: number;
  birthDay: number;
  expression: number;
  kuaOwn: number;
  kuaFeeder: number;
  kuaDrain: number;
  dayFeedsKua: number;
  dayClashesKua: number;
  loShuMissing: number;
  sounds: Sounds;
  /** Most points the person's own "Feels right" / "Not for me" marks can add to or take from one digit (0 turns them off). */
  taste: number;
  /** Whole-number bonus for today's pattern numbers (see patterns.ts; 0 = none): the 12-digit triangle, and the mirror, complement and triangle heart of today's day and month. */
  patternTriangle12: number;
  patternMirror: number;
  patternComplement: number;
  patternTriangleHeart: number;
  /** Most points a person's marks on pattern numbers can add to or take from one method's bonus (0 turns learning off). */
  patternLearn: number;
  /** Largest random nudge added to a candidate's score so ties break and lists vary by person and day. */
  jitter: number;
}

export interface DateWeights {
  universalDay: number;
  weekdayPlanet: number;
  universalMonth: number;
  universalYear: number;
  dayOfMonth: number;
  stemElement: number;
  branchElement: number;
  feedsStem: number;
  sounds: Sounds;
  jitter: number;
}

export const DEFAULT_SOUNDS: Sounds = { 8: 2, 9: 1, 6: 1, 4: -3 };

/** Algo v1 defaults (spec §4). The owner can publish other values from the portal. */
export const DEFAULT_PERSONAL_WEIGHTS: PersonalWeights = {
  lifePath: 3,
  personalDay: 3,
  personalYear: 1,
  personalMonth: 1,
  birthDay: 1,
  expression: 2,
  kuaOwn: 2,
  kuaFeeder: 2,
  kuaDrain: -1,
  dayFeedsKua: 1,
  dayClashesKua: -1,
  loShuMissing: 1,
  sounds: DEFAULT_SOUNDS,
  taste: 3,
  patternTriangle12: 2,
  patternMirror: 2,
  patternComplement: 2,
  patternTriangleHeart: 2,
  patternLearn: 2,
  jitter: 0.75,
};

/** Algo v1 defaults for the date list (spec §4b). */
export const DEFAULT_DATE_WEIGHTS: DateWeights = {
  universalDay: 3,
  weekdayPlanet: 2,
  universalMonth: 1,
  universalYear: 1,
  dayOfMonth: 1,
  stemElement: 2,
  branchElement: 1,
  feedsStem: 1,
  sounds: DEFAULT_SOUNDS,
  jitter: 0.75,
};

export interface DigitScore<R extends string> {
  score: number;
  /** Each layer that gave this digit points, in the order they were added. */
  why: [R, number][];
}

function blank<R extends string>(): DigitScore<R>[] {
  return Array.from({ length: 10 }, () => ({ score: 0, why: [] }));
}

function adder<R extends string>(s: DigitScore<R>[]) {
  return (digit: number, points: number, reason: R) => {
    if (!points) return;
    const cell = s[digit];
    if (!cell) return;
    cell.score += points;
    cell.why.push([reason, points]);
  };
}

export interface PersonalContext extends CoreNumbers {
  kua: number;
  expression: number | null;
  /** Today's stem index (0 = 甲). */
  dayStem: number;
  /** Whether the person keeps Cantonese sounds on. */
  sounds: boolean;
  /** Net "Feels right" (+1) / "Not for me" (−1) marks per digit 0–9 from earlier days; capped by the taste weight. */
  taste?: readonly number[];
}

export function personalDigitScores(p: PersonalContext, w: PersonalWeights): DigitScore<PersonalReason>[] {
  const s = blank<PersonalReason>();
  const add = adder(s);
  add(root(p.lifePath), w.lifePath, "lifePath");
  add(p.personalDay, w.personalDay, "personalDay");
  add(p.personalYear, w.personalYear, "personalYear");
  add(p.personalMonth, w.personalMonth, "personalMonth");
  add(p.birthDay, w.birthDay, "birthDay");
  if (p.expression != null) add(root(p.expression), w.expression, "expression");
  const el = kuaElement(p.kua);
  for (const x of HETU[el]) add(x, w.kuaOwn, "kuaOwn");
  for (const x of HETU[feederOf(el)]) add(x, w.kuaFeeder, "kuaFeeder");
  for (const x of HETU[FEEDS[el]]) add(x, w.kuaDrain, "kuaDrain");
  const day = STEM_ELEMENT[p.dayStem] as Element;
  if (FEEDS[day] === el) for (const x of HETU[day]) add(x, w.dayFeedsKua, "dayFeedsKua");
  if (CONTROLS[day] === el) for (const x of HETU[day]) add(x, w.dayClashesKua, "dayClashesKua");
  for (const x of p.loShuMissing) add(x, w.loShuMissing, "loShuMissing");
  if (p.sounds) for (const [digit, points] of Object.entries(w.sounds)) add(Number(digit), points ?? 0, "sounds");
  if (p.taste) for (let d = 0; d < 10; d++) add(d, Math.max(-w.taste, Math.min(w.taste, Math.trunc(p.taste[d] ?? 0))), "taste");
  return s;
}

export function kuaElement(kua: number): Element {
  const el = KUA_ELEMENT[kua];
  if (!el) throw new RangeError(`invalid Kua number ${kua}`);
  return el;
}

/** Chaldean planetary numbers by weekday, Sunday first: Sun 1, Moon 2, Mars 9, Mercury 5, Jupiter 3, Venus 6, Saturn 8. */
export const WEEKDAY_PLANET = [1, 2, 9, 5, 3, 6, 8] as const;
export const PLANET_NAMES = ["sun", "moon", "mars", "mercury", "jupiter", "venus", "saturn"] as const;

export interface DateContext extends UniversalNumbers {
  weekday: number;
  planet: number;
  stem: number;
  branch: number;
  sounds: boolean;
}

export function dateDigitScores(q: DateContext, w: DateWeights): DigitScore<DateReason>[] {
  const s = blank<DateReason>();
  const add = adder(s);
  add(q.universalDay, w.universalDay, "universalDay");
  add(q.planet, w.weekdayPlanet, "weekdayPlanet");
  add(q.universalMonth, w.universalMonth, "universalMonth");
  add(q.universalYear, w.universalYear, "universalYear");
  add(q.dayOfMonth, w.dayOfMonth, "dayOfMonth");
  const stemEl = STEM_ELEMENT[q.stem] as Element;
  for (const x of HETU[stemEl]) add(x, w.stemElement, "stemElement");
  for (const x of HETU[BRANCH_ELEMENT[q.branch] as Element]) add(x, w.branchElement, "branchElement");
  for (const x of HETU[feederOf(stemEl)]) add(x, w.feedsStem, "feedsStem");
  if (q.sounds) for (const [digit, points] of Object.entries(w.sounds)) add(Number(digit), points ?? 0, "sounds");
  return s;
}
