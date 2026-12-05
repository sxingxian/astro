"use client";

import type { Match } from "./match";

/** A short excerpt around the match, with the matched words marked. */
export function Excerpt({ match }: { match: Match }) {
  const from = Math.max(0, match.start - 24);
  const to = Math.min(match.text.length, match.end + 36);
  return (
    <span className="block text-[13px] leading-snug text-muted">
      {from > 0 ? "…" : ""}
      {match.text.slice(from, match.start)}
      <mark className="rounded bg-accent/30 px-0.5 text-moon">{match.text.slice(match.start, match.end)}</mark>
      {match.text.slice(match.end, to)}
      {to < match.text.length ? "…" : ""}
    </span>
  );
}

export { firstMatch, fold, type Match } from "./match";
