import type { StripeMode } from "@astro/db/schema";
import type { StripeConfig } from "@astro/server";

/** Stripe for one mode, or null when that mode's keys aren't set. Test and live are separate accounts in effect. */
export type StripeFor = (mode: StripeMode) => StripeConfig | null;

/** One queue message: one step of one paid reading (or its refund). */
export type StepMessage = {
  readingId: string;
  step: "write" | "check_1" | "check_2" | "revise" | "screen_1" | "screen_2" | "refund";
  tries: number;
  /** Screening only: when the reader sent the reply (ms). After 30 minutes without an AI service it goes back to them. */
  since?: number;
  /** A "Challenge this reading" step (Plan 5 Part 3), on the reading's reading_challenge row. */
  challenge?: true;
};

/** Runs the paid readings sweep, then queues the next one (no cron trigger; see sweepLease). */
export type SweepMessage = { kind: "sweep" };

/** Anything on the readings queue. */
export type QueueMessage = StepMessage | SweepMessage;

/** What sends queue messages (the Workers queue binding, or a stand-in in tests). */
export type Send = (m: StepMessage, opts?: { delaySeconds?: number }) => Promise<void>;

/** Sends several queue messages in one call (the sweep). */
export type SendMany = (ms: StepMessage[]) => Promise<void>;
