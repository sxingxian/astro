/**
 * Professional spreads (professional reader plan, Part 5, board 8): each a single pick of several cards from the whole
 * deck, one per position, in order. The first three are free daily spreads for members; the Celtic Cross is Ask only.
 */
export const SPREAD_POSITIONS = {
  sao: ["situation", "action", "outcome"],
  mbs: ["mind", "body", "spirit"],
  paths: ["now", "path_a", "outcome_a", "path_b", "outcome_b"],
  celtic: ["heart", "crossing", "root", "past", "crown", "next", "self", "around", "hopes", "outcome"]
} as const;
export type PositionedSpread = keyof typeof SPREAD_POSITIONS;
export type SpreadPosition = (typeof SPREAD_POSITIONS)[PositionedSpread][number];
/** The free daily ones. */
export const EXTRA_SPREADS = ["sao", "mbs", "paths"] as const satisfies readonly PositionedSpread[];
export type ExtraSpread = (typeof EXTRA_SPREADS)[number];
export const isExtraSpread = (s: string): s is ExtraSpread => (EXTRA_SPREADS as readonly string[]).includes(s);
