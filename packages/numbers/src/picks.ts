import { reduce } from "./numerology.ts";
import type { Rand } from "./random.ts";

/** The numbers the whole-number bonuses look for. Personal: Life Path root and Personal Day; date: planet and Universal Day. */
export interface Anchors {
  /** +2 to a 4-digit number whose digits reduce to it; +1 to a 1–49 number whose digits reduce to it. */
  a: number;
  /** +2 to a 4-digit number whose digits reduce to it; the number of the day reduces to it. */
  b: number;
  /** +2 to this 1–49 number (birth day, or the date's day). */
  day: number;
  /** +1 to this 1–49 number (birth month, or the date's month). */
  month: number;
}

type Scores = readonly { score: number }[];
const at = (ds: Scores, digit: number) => ds[digit]?.score ?? 0;

export interface FourDigitPick {
  value: string;
  /** 0–100: this pick's score against the #1 pick's. */
  resonance: number;
  /** Which whole-number bonuses it got. */
  sumIsA: boolean;
  sumIsB: boolean;
  /** Points from being one of today's pattern numbers (shown to people only as "Today's pattern"). */
  pattern?: number;
}

const KEEP = 300;

/**
 * Five 4-digit numbers: every number from 0000 to 9999 is scored (sum of its digit scores, +2 when its digits reduce
 * to anchor a, +2 when they reduce to anchor b, −4 for four of a kind) plus jitter; then the best are taken that have
 * at most two of any digit, aren't a reshuffle of an earlier pick, and differ from every earlier pick in two places.
 */
export function fourDigitPicks(ds: Scores, anchors: Anchors, jitter: number, rand: Rand, extra?: ReadonlyMap<number, number>): FourDigitPick[] {
  const a = reduce(anchors.a);
  const cand = new Float64Array(10000);
  let top: number[] = [];
  let floor = -Infinity;
  for (let n = 0; n < 10000; n++) {
    const d0 = (n / 1000) | 0;
    const d1 = ((n / 100) | 0) % 10;
    const d2 = ((n / 10) | 0) % 10;
    const d3 = n % 10;
    let sc = at(ds, d0) + at(ds, d1) + at(ds, d2) + at(ds, d3);
    const r = reduce(d0 + d1 + d2 + d3);
    if (r === a) sc += 2;
    if (r === anchors.b) sc += 2;
    if (d0 === d1 && d1 === d2 && d2 === d3) sc -= 4;
    if (extra) sc += extra.get(n) ?? 0;
    sc += rand() * jitter;
    cand[n] = sc;
    // Bounded selection: keep roughly the best KEEP without sorting all 10,000.
    if (sc <= floor) continue;
    top.push(n);
    if (top.length > 2 * KEEP) {
      top.sort((x, y) => (cand[y] as number) - (cand[x] as number));
      top = top.slice(0, KEEP);
      floor = cand[top[KEEP - 1] as number] as number;
    }
  }
  top.sort((x, y) => (cand[y] as number) - (cand[x] as number));
  const picks: string[] = [];
  const sorted = (s: string) => [...s].sort().join("");
  for (const n of top) {
    const s = String(n).padStart(4, "0");
    const counts: Record<string, number> = {};
    let tooMany = false;
    for (const ch of s) if ((counts[ch] = (counts[ch] ?? 0) + 1) > 2) tooMany = true;
    if (tooMany) continue;
    if (picks.some((q) => sorted(q) === sorted(s))) continue;
    if (picks.every((q) => [...s].filter((ch, i) => ch !== q[i]).length >= 2)) picks.push(s);
    if (picks.length === 5) break;
  }
  const best = cand[Number(picks[0])] as number;
  return picks.map((value) => {
    const r = reduce([...value].reduce((x, ch) => x + Number(ch), 0));
    const pattern = extra?.get(Number(value));
    return { value, resonance: Math.round(((cand[Number(value)] as number) / best) * 100), sumIsA: r === a, sumIsB: r === anchors.b, ...(pattern ? { pattern } : {}) };
  });
}

/** Score of a number from 1 to 49, without jitter. */
export function numberScore(ds: Scores, anchors: Anchors, n: number): number {
  const tens = (n / 10) | 0;
  const units = n % 10;
  let sc = 2 * at(ds, reduce(n)) + at(ds, units) + (tens ? 0.5 * at(ds, tens) : 0);
  if (n === anchors.day) sc += 2;
  if (n === anchors.month) sc += 1;
  if (reduce(n) === reduce(anchors.a)) sc += 1;
  return sc;
}

export interface SetPick {
  /** The 6 main numbers, ascending. */
  main: number[];
  /** The extra number, shown apart; not in `main`. */
  extra: number;
  /** 0–100, from the 6 main numbers only. */
  resonance: number;
}

/**
 * Five sets of 6 from 1–49 plus an extra number each. Sets come from a seeded weighted draw
 * (weight e^(4 × normalised score)) and are kept only with at least 2 numbers above 31, at least 3 tens groups, and at
 * most 2 numbers shared with any earlier set. Each extra is the best-scoring number outside its set that isn't
 * already another set's extra.
 */
export function setPicks(ds: Scores, anchors: Anchors, jitter: number, rand: Rand): SetPick[] {
  const ns: { n: number; sc: number }[] = [];
  for (let n = 1; n <= 49; n++) ns.push({ n, sc: numberScore(ds, anchors, n) + rand() * jitter * 2 });
  let min = Infinity;
  let max = -Infinity;
  for (const x of ns) {
    if (x.sc < min) min = x.sc;
    if (x.sc > max) max = x.sc;
  }
  const norm = (x: number) => (x - min) / (max - min || 1);
  const weights = ns.map((x) => Math.exp(4 * norm(x.sc)));

  const sets: { main: number[]; score: number }[] = [];
  for (let guard = 0; sets.length < 5 && guard < 5000; guard++) {
    const pool = ns.map((x, i) => ({ ...x, wt: weights[i] as number }));
    const chosen: typeof pool = [];
    while (chosen.length < 6) {
      const total = pool.reduce((t, x) => t + x.wt, 0);
      let r = rand() * total;
      let i = 0;
      while ((r -= (pool[i] as { wt: number }).wt) > 0) i++;
      chosen.push(pool.splice(i, 1)[0] as (typeof pool)[number]);
    }
    const main = chosen.map((x) => x.n).sort((x, y) => x - y);
    if (main.filter((n) => n > 31).length < 2) continue;
    if (new Set(main.map((n) => (n / 10) | 0)).size < 3) continue;
    if (sets.some((s) => s.main.filter((n) => main.includes(n)).length > 2)) continue;
    sets.push({ main, score: chosen.reduce((t, x) => t + norm(x.sc), 0) / 6 });
  }
  if (sets.length < 5) throw new Error("could not find 5 sets"); // never seen in 7,320 test runs

  sets.sort((x, y) => y.score - x.score);
  const ranked = [...ns].sort((x, y) => y.sc - x.sc);
  const used = new Set<number>();
  const best = (sets[0] as { score: number }).score;
  return sets.map((s) => {
    const extra = (ranked.find((r) => !s.main.includes(r.n) && !used.has(r.n)) as { n: number }).n;
    used.add(extra);
    return { main: s.main, extra, resonance: Math.round((s.score / best) * 100) };
  });
}

/** The best-scoring 1–49 number whose digits reduce to anchor b (no jitter; ties go to the smaller number). */
export function numberOfTheDay(ds: Scores, anchors: Anchors): number {
  let best = -1;
  let bestScore = -Infinity;
  for (let n = 1; n <= 49; n++) {
    if (reduce(n) !== anchors.b) continue;
    const sc = numberScore(ds, anchors, n);
    if (sc > bestScore) {
      best = n;
      bestScore = sc;
    }
  }
  return best;
}

/** The 4 highest-scoring digits (ties go to the smaller digit). */
export function luckyDigits(ds: Scores): number[] {
  return [...ds.keys()].sort((x, y) => at(ds, y) - at(ds, x) || x - y).slice(0, 4);
}
