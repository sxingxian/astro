"use client";

import type { CardDeck } from "@astro/cards";
import { localTimeZone, postJson } from "../client";

export interface DeckState {
  stage: "single" | "majors" | "minors";
  size: number;
  fingerprint: string;
  picks: number[];
}

export interface StartState {
  sessionId: string;
  status: "picking" | "complete" | "deleted";
  /** The deck being drawn from, for the fan's wording (80 cards for Astro Marseille); Astro's when not given. */
  deck?: CardDeck;
  decks: DeckState[];
}

export type StartOutcome =
  | { kind: "ready"; state: StartState }
  | { kind: "done"; sessionId: string }
  | { kind: "deleted" }
  | { kind: "needs-check" }
  | { kind: "sign-up" }
  | { kind: "error"; message: "app.draw.guest_limit" | "app.draw.shuffle_failed" };

export async function startReading(spread: "one" | "three", turnstileToken?: string): Promise<StartOutcome> {
  const res = await postJson<StartState & { sessionId?: string }>("/api/draw/start", { spread, timeZone: localTimeZone(), turnstileToken });
  if (res.ok) return res.data.status === "complete" ? { kind: "done", sessionId: res.data.sessionId } : { kind: "ready", state: res.data };
  if (res.status === 409 && res.data.error === "daily_limit" && res.data.sessionId) return { kind: "done", sessionId: res.data.sessionId };
  // Today's reading was deleted: the day is used and there's nothing to open.
  if (res.status === 409 && res.data.error === "daily_limit" && (res.data as { deleted?: boolean }).deleted) return { kind: "deleted" };
  if (res.status === 403 && res.data.error === "verification_failed") return { kind: "needs-check" };
  if (res.status === 403 && res.data.error === "guest_spread") return { kind: "sign-up" };
  if (res.status === 429) return { kind: "error", message: "app.draw.guest_limit" };
  return { kind: "error", message: "app.draw.shuffle_failed" };
}

export async function pickCards(sessionId: string, stage: DeckState["stage"], positions: number[]): Promise<boolean> {
  return (await postJson("/api/draw/pick", { sessionId, stage, positions })).ok;
}

/** Picks cards for a paid reading (its own sealed decks): the person's own pick, or a reader's (`pickUrl`). */
export async function pickPaidCards(readingId: string, stage: DeckState["stage"], positions: number[], pickUrl?: string): Promise<boolean> {
  return (await postJson(pickUrl ?? `/api/ask/${encodeURIComponent(readingId)}/pick`, { stage, positions })).ok;
}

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
