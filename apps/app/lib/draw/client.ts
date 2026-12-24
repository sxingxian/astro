"use client";

import type { CardDeck } from "@astro/cards";
import { localTimeZone, postJson } from "../client";

export interface DeckState {
  stage: "single" | "majors" | "minors" | "oracle";
  size: number;
  fingerprint: string;
  picks: number[];
  /** The cards already turned, in order (missing where only their places are known). */
  cards?: PickedCard[];
}

export interface StartState {
  sessionId: string;
  status: "picking" | "complete" | "deleted";
  /** The deck being drawn from, for the fan's wording (80 cards for Astro Marseille); Astro's when not given. */
  deck?: CardDeck;
  decks: DeckState[];
  /** The reading's guidance card (spec 2026-12-09): Theme is drawn before the tarot, Advice after it. Both: `then` is the Advice card. */
  guidance?: GuidanceState | null;
  /** The area a member chose to read for (professional reader plan, Part 3). */
  focus?: "self" | "love" | "work" | "growth" | null;
}
type GuidanceState = { role: "theme" | "advice" | null; source: "sealed" | "own_deck"; size: number; fingerprint: string | null; picked: boolean; then?: GuidanceState };

/** Where a reading goes to draw its sealed guidance card. */
export const guidancePath = (sessionId: string) => `/guidance/${encodeURIComponent(sessionId)}`;
/** The guidance card to draw next: the card itself, or with Both (spec 2026-12-20 §6) its Advice card once the Theme card is drawn. */
export const guidanceSlot = <G extends { picked: boolean; then?: G }>(g: G | null | undefined): G | null => (g ? (g.then && g.picked ? g.then : g) : null);
/** True when the guidance card due next is a sealed one still to draw in this role. */
export const guidanceDue = (s: Pick<StartState, "guidance">, role: "theme" | "advice") => {
  const g = guidanceSlot(s.guidance);
  return g?.source === "sealed" && g.role === role && !g.picked;
};

export type StartOutcome =
  | { kind: "ready"; state: StartState }
  | { kind: "done"; sessionId: string }
  | { kind: "deleted" }
  | { kind: "needs-check" }
  | { kind: "sign-up" }
  | { kind: "error"; message: "app.draw.guest_limit" | "app.draw.shuffle_failed" | "app.oracle.off" };

export async function startReading(spread: "one" | "three" | "oracle_one" | "oracle_three" | "sao" | "mbs" | "paths", turnstileToken?: string): Promise<StartOutcome> {
  const res = await postJson<StartState & { sessionId?: string }>("/api/draw/start", { spread, timeZone: localTimeZone(), turnstileToken });
  if (res.ok) return res.data.status === "complete" ? { kind: "done", sessionId: res.data.sessionId } : { kind: "ready", state: res.data };
  if (res.status === 409 && res.data.error === "daily_limit" && res.data.sessionId) return { kind: "done", sessionId: res.data.sessionId };
  // Today's reading was deleted: the day is used and there's nothing to open.
  if (res.status === 409 && res.data.error === "daily_limit" && (res.data as { deleted?: boolean }).deleted) return { kind: "deleted" };
  if (res.status === 403 && res.data.error === "verification_failed") return { kind: "needs-check" };
  if (res.status === 403 && res.data.error === "guest_spread") return { kind: "sign-up" };
  if (res.status === 429) return { kind: "error", message: "app.draw.guest_limit" };
  if (res.status === 409 && res.data.error === "oracle_off") return { kind: "error", message: "app.oracle.off" };
  return { kind: "error", message: "app.draw.shuffle_failed" };
}

export interface PickedCard {
  position: number;
  cardId: string;
  orientation: "upright" | "reversed";
}
/** The cards turned so far in this stage; "stale" when another tab got there first (reload to see it); null when it didn't go through. */
export type Picked = PickedCard[] | "stale" | null;

/** Saves the places picked so far in this stage and returns their cards. Only the places leave the browser. */
async function savePicks(url: string, body: { sessionId?: string; stage: DeckState["stage"]; positions: number[] }): Promise<Picked> {
  const res = await postJson<{ cards: PickedCard[] }>(url, { ...body, partial: true });
  return res.ok ? res.data.cards : res.status === 409 ? "stale" : null;
}
export const pickCards = (sessionId: string, stage: DeckState["stage"], positions: number[]): Promise<Picked> => savePicks("/api/draw/pick", { sessionId, stage, positions });

/** Picks cards for a paid reading (its own sealed decks): the person's own pick, or a reader's (`pickUrl`). */
export const pickPaidCards = (readingId: string, stage: DeckState["stage"], positions: number[], pickUrl?: string): Promise<Picked> =>
  savePicks(pickUrl ?? `/api/ask/${encodeURIComponent(readingId)}/pick`, { stage, positions });

/**
 * A paid reading being picked: its id and its decks. A reader picking for the person posts to their own address
 * (`pickUrl`) and goes back to their Desk afterwards (`doneUrl`).
 */
export interface PaidPick {
  readingId: string;
  state: StartState;
  pickUrl?: string;
  doneUrl?: string;
}

/** Draws the reading's sealed guidance card at `position`; the card's id, or null when it couldn't. */
export async function pickGuidanceCard(sessionId: string, position: number): Promise<{ id: string; position: number } | null> {
  const res = await postJson<{ card: { id: string; position: number } }>("/api/draw/guidance", { sessionId, position });
  return res.ok ? res.data.card : null;
}
