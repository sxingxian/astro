import { and, eq, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { localDay, nextLocalMidnight } from "@astro/draw";
import { getSettings } from "@astro/server";
import type { StripeMode } from "@astro/db/schema";
import { ratings } from "../../reviews";
import { currencyFor, type Currency } from "../money";
import type { PauseCheck } from "../checkout";
import type { StripeFor } from "../types";

export interface ReaderCard {
  id: string;
  displayName: string;
  bio: string;
  focus: string[];
  /** The languages they read in ("en", "zh"), shown as "Reads in: English · 中文". */
  languages: string[];
  /** From 3 reviews (Plan 5 Part 3); null before that ("New reader"). */
  rating: { average: number; count: number } | null;
  /** Reads oracle cards: can take a request with a guidance card (spec 2026-12-09 §6.4). */
  readsOracle: boolean;
}

export interface ReaderOptions {
  currency: Currency;
  prices: { one: number | null; three: number | null };
  state: "open" | "paused" | "limit";
  mode: StripeMode;
  /** Approved readers taking requests now (never the person themselves). */
  readers: ReaderCard[];
  acceptHours: number;
  deadlineHours: number;
  limit: number;
  resetsAt: string;
  /** Staff only, while paused: what's met and what's missing. */
  checks?: PauseCheck[];
}

/** A reader who can take requests: still holds the reader role, account on, profile approved and named, taking requests. */
const AVAILABLE = sql`p.approved_at is not null and p.display_name is not null and p.taking_requests
  and exists (select 1 from reader_role rr where rr.user_id = p.user_id and rr.revoked_at is null)
  and exists (select 1 from "user" u where u.id = p.user_id and u.disabled_at is null)`;

/** `ziwei`: only readers approved for Zi Wei Dou Shu (Part D2). */
export async function availableReaders(db: AnyDb, exceptUserId: string, ziwei = false): Promise<ReaderCard[]> {
  const rows = rowsOf<{ user_id: string; display_name: string; bio: string | null; focus: string[]; languages: string[]; reads_oracle: boolean }>(
    await db.execute(sql`select p.user_id, p.display_name, p.bio, p.focus, p.languages, p.reads_oracle from reader_profile p
      where ${AVAILABLE} and p.user_id <> ${exceptUserId} ${ziwei ? sql`and p.reads_ziwei and p.ziwei_approved_at is not null` : sql``} order by p.display_name limit 50`)
  );
  const rated = await ratings(db, rows.map((r) => r.user_id));
  return rows.map((r) => ({ id: r.user_id, displayName: r.display_name, bio: r.bio ?? "", focus: r.focus ?? [], languages: r.languages ?? ["en"], rating: rated.get(r.user_id) ?? null, readsOracle: r.reads_oracle === true }));
}

export async function readerAvailable(db: AnyDb, readerId: string): Promise<boolean> {
  return rowsOf(await db.execute(sql`select 1 from reader_profile p where p.user_id = ${readerId} and ${AVAILABLE}`)).length > 0;
}

/** Paid readings of one kind that count towards today's limit: paid and not refunded. */
/**
 * Paid readings the person has today that count toward a daily limit (refunded and unpaid ones don't). `ai` is Ask's
 * AI readings; `own` is AI readings of own-deck draws, which have their own limit (Plan 5 Part 1).
 */
export async function usedToday(db: AnyDb, userId: string, day: string, kind: "ai" | "reader" | "own"): Promise<number> {
  const pr = schema.paidReading;
  const ownDeck = sql`exists (select 1 from draw_session d where d.id = ${pr.drawSessionId} and d.kind = 'own')`;
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(pr)
    .where(
      and(
        eq(pr.userId, userId),
        eq(pr.localDay, day),
        eq(pr.kind, kind === "reader" ? "reader" : "ai"),
        kind === "own" ? ownDeck : kind === "ai" ? sql`not ${ownDeck}` : undefined,
        sql`${pr.status} not in ('awaiting_payment', 'expired', 'refunded')`
      )
    );
  return Number(row?.n ?? 0);
}

/** What the Ask screen shows for a real reader: prices, timing, the readers to choose from, and whether they can pay now. */
export async function readerOptions(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, stripeFor: StripeFor | null, isStaff: (db: AnyDb, userId: string) => Promise<boolean>): Promise<ReaderOptions> {
  const currency = currencyFor(country);
  const s = await getSettings(db, ["stripe_mode", "reader_reading_on_sale", "reader_per_person_per_day", "reader_accept_hours", "reader_deadline_hours"] as const);
  const mode = s.stripe_mode;
  const [prices, used, readers, staffUser] = await Promise.all([
    db
      .select({ spread: schema.price.spread, amountMinor: schema.price.amountMinor, stripePriceId: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, "reader_reading"), eq(schema.price.currency, currency), eq(schema.price.mode, mode))),
    usedToday(db, userId, localDay(now, tz), "reader"),
    availableReaders(db, userId),
    isStaff(db, userId)
  ]);
  const staff = mode === "test" ? staffUser : true;
  const priceOf = (sp: "one" | "three") => prices.find((p) => p.spread === sp && p.stripePriceId)?.amountMinor ?? null;
  const keys = Boolean(stripeFor?.(mode));
  const priced = priceOf("one") !== null || priceOf("three") !== null;
  const open = keys && staff && s.reader_reading_on_sale && readers.length > 0 && priced;
  const checks: PauseCheck[] = [{ id: "mode", ok: true }, { id: "keys", ok: keys }, { id: "prices", ok: priced }, { id: "on_sale", ok: s.reader_reading_on_sale }, { id: "readers", ok: readers.length > 0 }];
  const limit = s.reader_per_person_per_day;
  return {
    currency,
    prices: { one: priceOf("one"), three: priceOf("three") },
    state: !open ? "paused" : used >= limit ? "limit" : "open",
    mode,
    readers: open ? readers : [],
    acceptHours: s.reader_accept_hours,
    deadlineHours: s.reader_deadline_hours,
    limit,
    resetsAt: nextLocalMidnight(now, tz).toISOString(),
    ...(!open && staffUser ? { checks } : {})
  };
}

/** For a draw a reader made for the person: the reader's approved name and whether it came from their own deck. */
export function drawnByQuery(db: AnyDb, userId: string, sessionId: string) {
  const pr = schema.paidReading;
  return db
    .select({ name: schema.readerProfile.displayName, approved: schema.readerProfile.approvedAt, source: schema.drawSession.source })
    .from(pr)
    .innerJoin(schema.drawSession, eq(schema.drawSession.id, pr.drawSessionId))
    .leftJoin(schema.readerProfile, eq(schema.readerProfile.userId, pr.readerId))
    .where(and(eq(pr.drawSessionId, sessionId), eq(pr.userId, userId), eq(pr.kind, "reader"), eq(pr.pickedBy, "reader")))
    .limit(1);
}

export const drawnByShape = (rows: { name: string | null; approved: Date | null; source: "sealed" | "reader_deck" | "own_deck" }[]): { name: string | null; ownDeck: boolean } | null =>
  rows[0] ? { name: rows[0].approved ? rows[0].name : null, ownDeck: rows[0].source === "reader_deck" } : null;
