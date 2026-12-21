import { getCard, type Element } from "@astro/cards";

/**
 * Reading the spread as a whole (professional reader plan, 21 Dec 2026, Part 1): what a reader notices across the
 * cards before telling one story. Only card data goes in; the wording lives in copy ("app.spread.*") so the owner can
 * edit it, and the paid AI gets the same facts in plain English.
 */
export type SpreadCard = { cardId: string; reversed: boolean };

export const ELEMENTS: readonly Element[] = ["fire", "water", "air", "earth"];

export type SpreadNote =
  | { kind: "elements"; lead: Element | null; missing: Element | null }
  | { kind: "majors"; n: number; total: number }
  | { kind: "climb" | "fall" }
  | { kind: "number"; number: number }
  | { kind: "reversed"; n: number; total: number }
  | { kind: "courts"; n: number };

export type SpreadReading = { counts: Record<Element, number>; notes: SpreadNote[] };

/** The notes, strongest first, at most three. `mixed`: Major and Minor cards came from one pool (not Three pairs). */
export function readSpread(cards: readonly SpreadCard[], opts: { mixed: boolean }): SpreadReading {
  const all = cards.map((c) => ({ ...getCard(c.cardId), reversed: c.reversed }));
  const counts: Record<Element, number> = { fire: 0, water: 0, air: 0, earth: 0 };
  for (const c of all) counts[c.element]++;
  const total = all.length;
  const notes: SpreadNote[] = [];
  if (total < 3) return { counts, notes };

  const top = Math.max(...ELEMENTS.map((e) => counts[e]));
  const leaders = ELEMENTS.filter((e) => counts[e] === top);
  const lead = leaders.length === 1 && top * 2 >= total ? leaders[0]! : null;
  const missing = total >= 4 ? (ELEMENTS.find((e) => counts[e] === 0) ?? null) : null;
  if (lead || missing) notes.push({ kind: "elements", lead, missing });

  const majors = all.filter((c) => c.arcana === "major");
  if (opts.mixed && majors.length * 2 >= total) notes.push({ kind: "majors", n: majors.length, total });
  if (majors.length >= 3) {
    const nums = majors.map((m) => m.number);
    if (nums.every((n, i) => i === 0 || n > nums[i - 1]!)) notes.push({ kind: "climb" });
    else if (nums.every((n, i) => i === 0 || n < nums[i - 1]!)) notes.push({ kind: "fall" });
  }

  const pips = all.filter((c) => c.arcana === "minor" && c.number <= 10).map((c) => c.number);
  const repeated = pips.find((n, i) => pips.indexOf(n) !== i);
  if (repeated !== undefined) notes.push({ kind: "number", number: repeated });

  const reversed = all.filter((c) => c.reversed).length;
  if (reversed >= 2 && reversed * 2 >= total) notes.push({ kind: "reversed", n: reversed, total });

  const courts = all.filter((c) => c.arcana === "minor" && c.number > 10).length;
  if (courts >= 2) notes.push({ kind: "courts", n: courts });

  return { counts, notes: notes.slice(0, 3) };
}

/** How two cards' elements get along, in the plain-words sense of elemental dignities. */
export type Bond = "same" | "support" | "tension" | "neutral";

export function bond(a: Element, b: Element): Bond {
  if (a === b) return "same";
  const pair = [a, b].sort().join("+");
  if (pair === "air+fire" || pair === "earth+water") return "support";
  if (pair === "fire+water" || pair === "air+earth") return "tension";
  return "neutral";
}

/** The facts for the paid writer and checker, in plain English. */
export function spreadFacts(cards: readonly SpreadCard[], opts: { mixed: boolean }): string[] {
  const { counts, notes } = readSpread(cards, opts);
  if (cards.length < 3) return [];
  const name = (e: Element) => e[0]!.toUpperCase() + e.slice(1);
  const lines = [`Elements: ${ELEMENTS.map((e) => `${name(e)} ${counts[e]}`).join(", ")}.`];
  for (const n of notes) {
    if (n.kind === "elements") lines.push([n.lead ? `${name(n.lead)} leads.` : "", n.missing ? `${name(n.missing)} is missing.` : ""].filter(Boolean).join(" "));
    if (n.kind === "majors") lines.push(`${n.n} of ${n.total} cards are Major Arcana: larger life themes are at work.`);
    if (n.kind === "climb") lines.push("The Major Arcana rise in number from first to last: a building arc.");
    if (n.kind === "fall") lines.push("The Major Arcana fall in number from first to last: something winding down or returning to basics.");
    if (n.kind === "number") lines.push(`The number ${n.number} repeats among the Minor cards.`);
    if (n.kind === "reversed") lines.push(`${n.n} of ${n.total} cards are reversed: inner work or delay.`);
    if (n.kind === "courts") lines.push(`${n.n} court cards: other people or roles are part of the story.`);
  }
  return lines;
}
