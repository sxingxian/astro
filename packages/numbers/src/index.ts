/**
 * Astro Numbers (spec: docs/spec/2026-12-09-numbers-design.md). Numerology and feng shui numbers for a person
 * (from their birth date) and for a date (the same for everyone).
 *
 * Every number here has exactly the same chance in any lottery draw as any other. The ranking is "resonance": how
 * well a number fits the person's (or the date's) profile. Nothing in this package, or worded from it, may say or
 * imply better odds.
 *
 * Pure and deterministic: the same inputs and key always give the same result, on every runtime. No dependencies.
 */
import { type Ymd, BRANCHES, STEMS, addDays, dayBranchIndex, dayStemIndex, formatYmd, parseYmd, weekday } from "./calendar.ts";
import { type CalculateAs, type Element, BRANCH_ELEMENT, STEM_ELEMENT, kuaNumber } from "./fengshui.ts";
import { coreNumbers, root, universalNumbers } from "./numerology.ts";
import { type Anchors, type FourDigitPick, type SetPick, fourDigitPicks, luckyDigits, numberOfTheDay, setPicks } from "./picks.ts";
import { type PatternMethod, PATTERN_METHODS, patternNumbers } from "./patterns.ts";
import { hmacSeed, seededRand } from "./random.ts";
import {
  type DateReason,
  type DateWeights,
  type DigitScore,
  type PersonalReason,
  type PersonalWeights,
  DEFAULT_DATE_WEIGHTS,
  DEFAULT_PERSONAL_WEIGHTS,
  PLANET_NAMES,
  WEEKDAY_PLANET,
  dateDigitScores,
  kuaElement,
  personalDigitScores,
} from "./scores.ts";

export { expressionNumber } from "./numerology.ts";
export { fold, LEGACY_METHODS, patternNumbers, patternsFrom, PATTERN_METHODS, PATTERN_STARTS, startNumbers, type PatternMethod, type Patterns, type PatternStart, type PatternStartNumbers } from "./patterns.ts";
export { kuaNumber, type CalculateAs, type Element } from "./fengshui.ts";
export { parseYmd, formatYmd, lunarYear, MIN_YEAR, MAX_YEAR, type Ymd } from "./calendar.ts";
export {
  DEFAULT_DATE_WEIGHTS,
  DEFAULT_PERSONAL_WEIGHTS,
  type DateReason,
  type DateWeights,
  type DigitScore,
  type PersonalReason,
  type PersonalWeights,
} from "./scores.ts";
export type { FourDigitPick, SetPick } from "./picks.ts";
export * from "./points.ts";

export const ALGO_VERSION = "v1";

/** What the person enters once (stored encrypted as numbers_profile). */
export interface NumbersProfile {
  /** YYYY-MM-DD. */
  birth: string;
  calculateAs: CalculateAs;
  /** Expression number from their name (worked out on their phone), or null. */
  expression: number | null;
  /** Cantonese number sounds on or off. */
  sounds: boolean;
}

export interface PersonalResult {
  version: string;
  date: string;
  core: {
    lifePath: number;
    personalYear: number;
    personalMonth: number;
    personalDay: number;
    birthDay: number;
    expression: number | null;
    loShuMissing: number[];
    kua: number;
    kuaElement: Element;
    dayStem: string;
    dayElement: Element;
  };
  digits: DigitScore<PersonalReason>[];
  luckyDigits: number[];
  numberOfTheDay: number;
  /** The number of the day for each of the next 7 days. */
  week: { date: string; number: number; personalDay: number }[];
  fourDigit: FourDigitPick[];
  sets: SetPick[];
}

/** The free part: the number of the day only (owner, 9 Dec). */
export interface PersonalFree {
  version: string;
  date: string;
  numberOfTheDay: number;
  personalDay: number;
}

export interface DateResult {
  version: string;
  date: string;
  universalDay: number;
  universalMonth: number;
  universalYear: number;
  weekday: number;
  planet: number;
  planetName: (typeof PLANET_NAMES)[number];
  stem: string;
  branch: string;
  stemElement: Element;
  branchElement: Element;
  digits: DigitScore<DateReason>[];
  numberOfTheDay: number;
  fourDigit: FourDigitPick[];
  sets: SetPick[];
}

const VALID_EXPRESSION = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 22, 33]);

function checkProfile(p: NumbersProfile): Ymd {
  const birth = parseYmd(p?.birth);
  if (!birth) throw new RangeError("birth must be a real date, YYYY-MM-DD, in the supported years");
  if (p.calculateAs !== "male" && p.calculateAs !== "female") throw new RangeError("calculateAs must be male or female");
  if (p.expression != null && !VALID_EXPRESSION.has(p.expression)) throw new RangeError("expression must be 1–9, 11, 22 or 33");
  if (typeof p.sounds !== "boolean") throw new RangeError("sounds must be true or false");
  return birth;
}

function checkDay(s: string, what: string): Ymd {
  const d = parseYmd(s);
  if (!d) throw new RangeError(`${what} must be a real date, YYYY-MM-DD, in the supported years`);
  return d;
}

// Seed messages use y-m-d without leading zeros (kept from the prototype the spec's examples came from).
const plain = ({ y, m, d }: Ymd) => `${y}-${m}-${d}`;

function checkTaste(t: readonly number[] | undefined): readonly number[] | undefined {
  if (t === undefined) return undefined;
  if (!Array.isArray(t) || t.length !== 10 || !t.every((v) => Number.isInteger(v) && Math.abs(v) <= 10_000)) throw new RangeError("taste must be 10 whole numbers");
  return t;
}

export const PATTERN_POINTS = { triangle12: "patternTriangle12", mirror: "patternMirror", complement: "patternComplement", triangleHeart: "patternTriangleHeart" } as const satisfies Record<PatternMethod, keyof PersonalWeights>;

/** value → bonus for today's pattern numbers (when two methods give the same number, the bigger bonus). */
function patternBonus(birth: Ymd, day: Ymd, w: PersonalWeights, learn?: Partial<Record<PatternMethod, number>>): Map<number, number> {
  const p = patternNumbers(birth, day);
  const out = new Map<number, number>();
  for (const m of PATTERN_METHODS) {
    const l = learn?.[m] ?? 0;
    if (!Number.isInteger(l) || Math.abs(l) > 100) throw new RangeError("learn must be whole numbers");
    const pts = Math.max(0, w[PATTERN_POINTS[m]] + Math.max(-w.patternLearn, Math.min(w.patternLearn, l)));
    const n = Number(p[m]);
    if (pts > (out.get(n) ?? 0)) out.set(n, pts);
  }
  return out;
}

function personalScores(profile: NumbersProfile, birth: Ymd, day: Ymd, weights: PersonalWeights, taste?: readonly number[]) {
  const core = coreNumbers(birth, day);
  const kua = kuaNumber(birth, profile.calculateAs);
  const stem = dayStemIndex(day);
  const digits = personalDigitScores({ ...core, kua, expression: profile.expression, dayStem: stem, sounds: profile.sounds, taste }, weights);
  const anchors: Anchors = { a: root(core.lifePath), b: core.personalDay, day: birth.d, month: birth.m };
  return { core, kua, stem, digits, anchors };
}

/** Everything a Daily pass shows for one person on one day. `today` is their local date. */
export async function personalNumbers(args: {
  userId: string;
  profile: NumbersProfile;
  today: string;
  key: string;
  weights?: PersonalWeights;
  /** Net marks per digit from earlier days (see PersonalContext.taste). */
  taste?: readonly number[];
  /** What the person's marks on pattern numbers have taught each method (whole points; capped by patternLearn). */
  learn?: Partial<Record<PatternMethod, number>>;
}): Promise<PersonalResult> {
  const { userId, profile, key } = args;
  const weights = args.weights ?? DEFAULT_PERSONAL_WEIGHTS;
  const taste = checkTaste(args.taste);
  if (typeof userId !== "string" || userId.length === 0 || userId.length > 128) throw new RangeError("userId is required");
  const birth = checkProfile(profile);
  const day = checkDay(args.today, "today");
  if (formatYmd(birth) > formatYmd(day)) throw new RangeError("birth is after today");

  const { core, kua, stem, digits, anchors } = personalScores(profile, birth, day, weights, taste);
  const rand = seededRand(await hmacSeed(key, `${userId}|${plain(birth)}|${profile.calculateAs}|${plain(day)}|${ALGO_VERSION}`));
  // Order matters: the 4-digit picks draw from the generator first, then the sets.
  const fourDigit = fourDigitPicks(digits, anchors, weights.jitter, rand, patternBonus(birth, day, weights, args.learn));
  const sets = setPicks(digits, anchors, weights.jitter, rand);

  const week = [];
  for (let i = 1; i <= 7; i++) {
    const d = addDays(day, i);
    const w = personalScores(profile, birth, d, weights, taste);
    week.push({ date: formatYmd(d), number: numberOfTheDay(w.digits, w.anchors), personalDay: w.core.personalDay });
  }

  return {
    version: ALGO_VERSION,
    date: formatYmd(day),
    core: {
      ...core,
      expression: profile.expression,
      kua,
      kuaElement: kuaElement(kua),
      dayStem: STEMS[stem] as string,
      dayElement: STEM_ELEMENT[stem] as Element,
    },
    digits,
    luckyDigits: luckyDigits(digits),
    numberOfTheDay: numberOfTheDay(digits, anchors),
    week,
    fourDigit,
    sets,
  };
}

/**
 * The free view on its own: the number of the day and its Personal Day, without working out the lists (no key, no
 * jitter, a fraction of the CPU). Always equal to `personalFree(await personalNumbers(...))` for the same inputs.
 */
export function personalFreeNumbers(args: { profile: NumbersProfile; today: string; weights?: PersonalWeights; taste?: readonly number[] }): PersonalFree {
  const weights = args.weights ?? DEFAULT_PERSONAL_WEIGHTS;
  const taste = checkTaste(args.taste);
  const birth = checkProfile(args.profile);
  const day = checkDay(args.today, "today");
  if (formatYmd(birth) > formatYmd(day)) throw new RangeError("birth is after today");
  const { core, digits, anchors } = personalScores(args.profile, birth, day, weights, taste);
  return { version: ALGO_VERSION, date: formatYmd(day), numberOfTheDay: numberOfTheDay(digits, anchors), personalDay: core.personalDay };
}

/** The free view, cut from a full result so free and pass never disagree. Contains nothing else. */
export function personalFree(r: PersonalResult): PersonalFree {
  return { version: r.version, date: r.date, numberOfTheDay: r.numberOfTheDay, personalDay: r.core.personalDay };
}

/** The list for a date: from the date alone, so the same for everyone. */
export async function dateNumbers(args: { date: string; key: string; weights?: DateWeights; sounds?: boolean }): Promise<DateResult> {
  const weights = args.weights ?? DEFAULT_DATE_WEIGHTS;
  const day = checkDay(args.date, "date");
  const u = universalNumbers(day);
  const wd = weekday(day);
  const planet = WEEKDAY_PLANET[wd] as number;
  const stem = dayStemIndex(day);
  const branch = dayBranchIndex(day);
  const digits = dateDigitScores({ ...u, weekday: wd, planet, stem, branch, sounds: args.sounds ?? true }, weights);
  const anchors: Anchors = { a: planet, b: u.universalDay, day: day.d, month: day.m };
  const rand = seededRand(await hmacSeed(args.key, `date|${plain(day)}|${ALGO_VERSION}`));
  const fourDigit = fourDigitPicks(digits, anchors, weights.jitter, rand);
  const sets = setPicks(digits, anchors, weights.jitter, rand);
  return {
    version: ALGO_VERSION,
    date: formatYmd(day),
    ...u,
    weekday: wd,
    planet,
    planetName: PLANET_NAMES[wd] as (typeof PLANET_NAMES)[number],
    stem: STEMS[stem] as string,
    branch: BRANCHES[branch] as string,
    stemElement: STEM_ELEMENT[stem] as Element,
    branchElement: BRANCH_ELEMENT[branch] as Element,
    digits,
    numberOfTheDay: numberOfTheDay(digits, anchors),
    fourDigit,
    sets,
  };
}
