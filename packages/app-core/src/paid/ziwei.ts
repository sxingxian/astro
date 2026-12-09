import { and, desc, eq, inArray, schema, type AnyDb } from "@astro/db";
import type { StripeMode } from "@astro/db/schema";
import { localDay, nextLocalMidnight } from "@astro/draw";
import { createCheckoutSession, decryptKey, encryptKey, getSettings, spendToday } from "@astro/server";
import { AUX_STARS, BRANCHES, MAIN_STARS, MUTAGENS, STEMS, type Palace, type ZiweiChart } from "@astro/ziwei";
import { z } from "zod";
import { openProfile, readProfileRow } from "../ziwei";
import { isStaff } from "./checkout";
import { currencyFor, type Currency } from "./money";
import type { Draft } from "./replies";
import { usedToday } from "./reader/checkout";
import { screenQuestion } from "./screen";
import { badRefunds, BREAKER_AT, servicesReady } from "./services";
import type { StripeFor } from "./types";

/**
 * Zi Wei AI readings (spec 2026-12-09 §9, Part C2): the current decade, this year, or a question, read from the
 * person's saved chart. Paid like a tarot reading (card held, charged on delivery, refunded if it can't pass its
 * checks), written and checked by the same queue steps. The writer sees the chart and timing only, never birth details.
 */

export const ZIWEI_SCOPES = ["decade", "year", "question"] as const;
export type ZiweiScope = (typeof ZIWEI_SCOPES)[number];

const STARS = [...MAIN_STARS, ...AUX_STARS] as const;
const layer = {
  branch: z.enum(BRANCHES),
  stem: z.enum(STEMS),
  mutagens: z.strictObject(Object.fromEntries(MUTAGENS.map((m) => [m, z.enum(STARS)])) as Record<(typeof MUTAGENS)[number], z.ZodEnum<{ [K in (typeof STARS)[number]]: K }>>)
};
/** The timing the browser works out for today (the server can't: too slow for Workers Free). Only its shape is checked. */
export const timingSchema = z.strictObject({
  decade: z.strictObject({ ...layer, range: z.tuple([z.number().int().min(1).max(130), z.number().int().min(1).max(130)]) }),
  year: z.strictObject({ ...layer, yearBranch: z.enum(BRANCHES) })
});
export type ZiweiTiming = z.infer<typeof timingSchema>;

/** What a Zi Wei reading is written from, sealed on the reading: the chart and the timing on the day it was bought. */
export interface ZiweiSnapshot {
  chart: ZiweiChart;
  timing: ZiweiTiming;
  asOf: string;
}

const aad = (readingId: string) => `paid_reading:${readingId}`;

export async function sealSnapshot(keyHex: string, readingId: string, s: ZiweiSnapshot): Promise<Uint8Array> {
  const { ciphertext, iv } = await encryptKey(keyHex, JSON.stringify(s), aad(readingId));
  const out = new Uint8Array(iv.length + ciphertext.length);
  out.set(iv);
  out.set(ciphertext, iv.length);
  return out;
}

export async function openSnapshot(keyHex: string, readingId: string, sealed: Uint8Array): Promise<ZiweiSnapshot> {
  const b = new Uint8Array(sealed);
  return JSON.parse(await decryptKey(keyHex, { iv: b.subarray(0, 12), ciphertext: b.subarray(12) }, aad(readingId))) as ZiweiSnapshot;
}

export interface ZiweiOptions {
  currency: Currency;
  prices: Record<ZiweiScope, number | null>;
  state: "open" | "paused" | "limit" | "no_chart";
  mode: StripeMode;
  limit: number;
  resetsAt: string;
}

/** What the Zi Wei Ask screen shows: the price per scope and whether the person can pay now (as for tarot AI readings). */
export async function ziweiOptions(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, stripeFor: StripeFor | null): Promise<ZiweiOptions> {
  const currency = currencyFor(country);
  const s = await getSettings(db, ["stripe_mode", "ziwei_ai_on_sale", "ai_per_person_per_day"] as const);
  const mode = s.stripe_mode;
  const [prices, used, staff, profile] = await Promise.all([
    db
      .select({ spread: schema.price.spread, amount: schema.price.amountMinor, priceId: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, "ziwei_ai"), eq(schema.price.currency, currency), eq(schema.price.mode, mode))),
    usedToday(db, userId, localDay(now, tz), "ai"),
    mode === "test" ? isStaff(db, userId) : Promise.resolve(true),
    readProfileRow(db, userId)
  ]);
  const priceOf = (v: ZiweiScope) => prices.find((p) => p.spread === v && p.priceId)?.amount ?? null;
  const priced = ZIWEI_SCOPES.some((v) => priceOf(v) !== null);
  const sellable = Boolean(stripeFor?.(mode)) && staff && s.ziwei_ai_on_sale && priced;
  const [ok, refunds, spend] = sellable ? await Promise.all([servicesReady(db, now), badRefunds(db, now), spendToday(db, now)]) : [false, 0, { spent: 0, cap: 0 }];
  const open = sellable && ok && refunds < BREAKER_AT && !(spend.spent > 0 && spend.spent >= spend.cap);
  const state = !profile?.sealed ? "no_chart" : !open ? "paused" : used >= s.ai_per_person_per_day ? "limit" : "open";
  return { currency, prices: { decade: priceOf("decade"), year: priceOf("year"), question: priceOf("question") }, state, mode, limit: s.ai_per_person_per_day, resetsAt: nextLocalMidnight(now, tz).toISOString() };
}

const OPEN_MS = 30 * 60_000;

/**
 * Starts paying for a Zi Wei reading: checks it can be sold now, seals the saved chart with today's timing onto a new
 * reading, and opens Stripe's checkout with the card only held. A question is screened for the safety stop first.
 */
export async function startZiweiCheckout(
  deps: { db: AnyDb; stripeFor: StripeFor | null; appUrl: string; now: Date; ziweiKey: string },
  input: { userId: string; email: string; scope: ZiweiScope; question: string; timing: ZiweiTiming; country: string | null; tz: string; locale: "en" | "zh" }
): Promise<{ url: string } | { refused: "support" | "paused" | "limit" | "no_chart" }> {
  const { db, now } = deps;
  const question = input.scope === "question" ? input.question.trim() : "";
  if (input.scope === "question" && (!question || screenQuestion(question) === "support")) return { refused: "support" };
  const options = await ziweiOptions(db, input.userId, input.country, input.tz, now, deps.stripeFor);
  if (options.state !== "open") return { refused: options.state };
  const amount = options.prices[input.scope];
  const stripe = deps.stripeFor?.(options.mode);
  if (amount === null || !stripe) return { refused: "paused" };
  const [price] = await db
    .select({ id: schema.price.stripePriceId })
    .from(schema.price)
    .where(and(eq(schema.price.product, "ziwei_ai"), eq(schema.price.spread, input.scope), eq(schema.price.currency, options.currency), eq(schema.price.mode, options.mode)));
  const row = await readProfileRow(db, input.userId);
  if (!price?.id || !row?.sealed) return { refused: row?.sealed ? "paused" : "no_chart" };
  const { chart } = await openProfile(deps.ziweiKey, input.userId, row.sealed);

  const pr = schema.paidReading;
  const id = crypto.randomUUID();
  const day = localDay(now, input.tz);
  const sealed = await sealSnapshot(deps.ziweiKey, id, { chart, timing: input.timing, asOf: day });
  await db.insert(pr).values({ id, userId: input.userId, kind: "ai", service: "ziwei", ziweiScope: input.scope, ziweiSealed: sealed, spread: null, question, currency: options.currency, amountMinor: amount, stripeMode: options.mode, timeZone: input.tz, localDay: day, locale: input.locale, held: true, createdAt: now, progressAt: now });
  const session = await createCheckoutSession(
    stripe,
    {
      mode: "payment",
      line_items: [{ price: price.id, quantity: 1 }],
      client_reference_id: id,
      metadata: { reading_id: id },
      allowed_payment_method_types: ["card"],
      payment_intent_data: { capture_method: "manual", metadata: { reading_id: id } },
      customer_email: input.email,
      success_url: `${deps.appUrl}/chart/reading/${id}`,
      cancel_url: `${deps.appUrl}/chart/ask?cancelled=1`,
      expires_at: Math.floor(now.getTime() / 1000) + OPEN_MS / 1000
    },
    `checkout-${id}`
  );
  await db.update(pr).set({ stripeSessionId: session.id }).where(eq(pr.id, id));
  return { url: session.url ?? "" };
}

export interface ZiweiReadingView {
  id: string;
  status: string;
  scope: ZiweiScope;
  question: string;
  currency: Currency;
  amount: number;
  createdAt: string;
  localDay: string;
  draft: Draft | null;
  checkedBy: { writer: string; checker1: string; checker2: string } | null;
  refundReason: string | null;
  charged: boolean;
  problemReported: boolean;
  /** The palace the reading centres on: the decade's, or the year's (also for a question). */
  palace: Palace | null;
}

/** A Zi Wei reading as its owner sees it. The timing palace comes from the seal, so the key is needed. */
export async function getZiweiReading(db: AnyDb, userId: string, id: string, keyHex: string | undefined): Promise<ZiweiReadingView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const pr = schema.paidReading;
  const [r] = await db.select().from(pr).where(and(eq(pr.id, id), eq(pr.userId, userId), eq(pr.service, "ziwei")));
  // Zi Wei readings are the person's own, never a partner's Stars order.
  if (!r || !r.ziweiScope || r.currency === "xtr") return null;
  const snap = keyHex && r.ziweiSealed ? await openSnapshot(keyHex, r.id, r.ziweiSealed).catch(() => null) : null;
  const services = r.services as Record<string, { company: string }> | null;
  return {
    id: r.id,
    status: r.status,
    scope: r.ziweiScope,
    question: r.question,
    currency: r.currency,
    amount: r.amountMinor,
    createdAt: r.createdAt.toISOString(),
    localDay: r.localDay,
    draft: r.status === "ready" ? (r.draft as Draft | null) : null,
    checkedBy: r.status === "ready" && services ? { writer: services.writer?.company ?? "", checker1: services.checker_1?.company ?? "", checker2: services.checker_2?.company ?? "" } : null,
    refundReason: r.refundReason,
    charged: !r.held || r.capturedAt !== null,
    problemReported: r.problem !== null,
    palace: snap ? (snap.chart.palaces[BRANCHES.indexOf((r.ziweiScope === "decade" ? snap.timing.decade : snap.timing.year).branch)]?.palace ?? null) : null
  };
}

/** The person's Zi Wei readings, newest first, for the Chart page (paid or being written; refunds shown as such). */
export async function listZiweiReadings(db: AnyDb, userId: string) {
  const pr = schema.paidReading;
  const rows = await db
    .select({ id: pr.id, status: pr.status, scope: pr.ziweiScope, question: pr.question, localDay: pr.localDay })
    .from(pr)
    .where(and(eq(pr.userId, userId), eq(pr.service, "ziwei"), inArray(pr.status, ["writing", "ready", "refunding", "refunded"])))
    .orderBy(desc(pr.createdAt))
    .limit(20);
  return rows.map((r) => ({ ...r, question: r.question.length > 80 ? `${r.question.slice(0, 79)}…` : r.question }));
}
