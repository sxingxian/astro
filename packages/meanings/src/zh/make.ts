import type { Meaning } from "../types";

type Upright = [summary: string, ...body: string[]];
type Reversed = [summary: string, first: string, second: string];

/** Builds a Major's meaning in Chinese: upright [summary, ...paragraphs], reversed [summary, p1, p2]. */
export function major(cardId: string, up: Upright, rev: Reversed, asTheme: string, past: string, present: string, future: string): Meaning {
  const [upSummary, ...upBody] = up;
  const [revSummary, ...revBody] = rev;
  return { cardId, upright: { summary: upSummary, body: upBody }, reversed: { summary: revSummary, body: revBody }, asTheme, positions: { past, present, future } };
}

export { minor } from "../make";
