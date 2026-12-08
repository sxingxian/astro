import { eq, schema, sql, type AnyDb } from "@astro/db";
import { getSettings } from "../settings";
import type { Usage } from "./providers";

/** A service's prices: millionths of a dollar per million tokens, in and out. */
export type Prices = { priceInMicro: number; priceOutMicro: number };

/** What one reply cost, in millionths of a dollar (rounded up, so the total never runs low). */
export const costMicro = (p: Prices, u: Usage) => Math.ceil((u.in * p.priceInMicro + u.out * p.priceOutMicro) / 1_000_000);

/** The UTC day a spend counts for (the dashboard's days). */
export const spendDay = (now: Date) => now.toISOString().slice(0, 10);

/** Adds one reply's cost to the day's total. Free services (or no usage) add nothing. Never fails the caller. */
export async function addSpend(db: AnyDb, p: Prices, u: Usage | undefined, now: Date): Promise<void> {
  const micro = u ? costMicro(p, u) : 0;
  if (micro <= 0) return;
  await db
    .insert(schema.aiSpend)
    .values({ day: spendDay(now), microUsd: micro })
    .onConflictDoUpdate({ target: schema.aiSpend.day, set: { microUsd: sql`${schema.aiSpend.microUsd} + ${micro}` } })
    .catch((e: unknown) => console.error("astro: AI spend not recorded", e instanceof Error ? e.message : e));
}

/** The query for today's spend so far, for a batch: at most one row, `micro` in millionths of a dollar. */
export const spendTodayQuery = (db: Pick<AnyDb, "select">, now: Date) => db.select({ micro: schema.aiSpend.microUsd }).from(schema.aiSpend).where(eq(schema.aiSpend.day, spendDay(now)));

/** Today's spend and the cap, both in millionths of a dollar. */
export async function spendToday(db: AnyDb, now: Date): Promise<{ spent: number; cap: number }> {
  const [[row], settings] = await Promise.all([spendTodayQuery(db, now), getSettings(db, ["ai_daily_cap_usd"])]);
  return { spent: Number(row?.micro ?? 0), cap: Math.round(settings.ai_daily_cap_usd * 1_000_000) };
}

/**
 * Whether today's AI spend has reached the cap: AI readings and paid challenges stop selling until the next UTC day.
 * Nothing spent is never "reached", so a cap of 0 still lets free services sell but stops at the first paid reply.
 */
export async function capReached(db: AnyDb, now: Date): Promise<boolean> {
  const { spent, cap } = await spendToday(db, now);
  return spent > 0 && spent >= cap;
}

/** Formats millionths of a dollar as dollars and cents ("$1.24"). */
export const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
