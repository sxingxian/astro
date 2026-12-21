import { and, desc, eq, inArray, notInArray, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import type { StripeMode } from "@astro/db/schema";
import { localDay, nextLocalMidnight } from "@astro/draw";
import { createCheckoutSession, decryptKey, encryptKey, getSettings, spendToday } from "@astro/server";
import { AUX_STARS, BOSHI, BRANCHES, CHANGSHENG, JIANGQIAN, MAIN_STARS, MINOR_STARS, MOVING_STARS, MUTAGENS, STEMS, SUIQIAN, type Palace, type ZiweiChart } from "@astro/ziwei";
import { z } from "zod";
import { openProfile, readProfileRow } from "../ziwei";
import { keptChartOf, type Relation } from "../ziwei-people";
import { isStaff } from "./checkout";
import { currencyFor, type Currency } from "./money";
import type { Draft } from "./replies";
import { availableReaders, usedToday, type ReaderCard } from "./reader/checkout";
import { sealBirth } from "./ziwei-birth";
import { screenQuestion } from "./screen";
import { reviewView, type ReviewView } from "../reviews";
import { badRefunds, BREAKER_AT, servicesReady } from "./services";
import type { StripeFor } from "./types";

/**
 * Zi Wei AI readings (spec 2026-12-09 §9, Part C2): the current decade, this year, or a question, read from the
 * person's saved chart. Paid like a tarot reading (card held, charged on delivery, refunded if it can't pass its
 * checks), written and checked by the same queue steps. The writer sees the chart and timing only, never birth details.
 */

/**
 * What a reading covers. "chart" (Part 4): the whole birth chart read together, with its star groups and patterns.
 * "pair" (Part 7, AI only): how the person's chart and a chart they keep for someone else meet (合盘).
 */
export const ZIWEI_SCOPES = ["decade", "year", "question", "chart", "pair"] as const;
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

const moving = z.array(z.array(z.enum(MOVING_STARS)).max(MOVING_STARS.length)).length(12);
/**
 * E6: the detailed chart's extras, worked out in the browser at checkout (iztro is too slow here): minor stars, the
 * four spirits and the decade's and year's moving stars, palace by palace in branch order. Known keys only, so nothing
 * free-form reaches the AI; 来因, 自化 and 飞星 come from the chart itself.
 */
export const detailSchema = z.strictObject({
  palaces: z
    .array(
      z.strictObject({
        minor: z.array(z.enum(MINOR_STARS)).max(12),
        spirits: z.strictObject({ changsheng: z.enum(CHANGSHENG), boshi: z.enum(BOSHI), jiangqian: z.enum(JIANGQIAN), suiqian: z.enum(SUIQIAN) })
      })
    )
    .length(12),
  moving: z.strictObject({ decade: moving, year: moving })
});
export type ZiweiDetail = z.infer<typeof detailSchema>;

/** What a Zi Wei reading is written from, sealed on the reading: the chart and the timing on the day it was bought. */
export interface ZiweiSnapshot {
  chart: ZiweiChart;
  timing: ZiweiTiming;
  asOf: string;
  /** The detailed chart's extras (E6); missing on readings bought before it, or from an older app. */
  detail?: ZiweiDetail | null;
  /** A Together reading's other chart (Part 7) and how they relate: the chart only, never a name or birth details. */
  other?: { chart: ZiweiChart; relation: Relation } | null;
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

type ZiweiState = "open" | "paused" | "limit" | "no_chart";

export interface ZiweiOptions {
  currency: Currency;
  /** AI readings: the price per scope and whether the person can pay now. */
  prices: Record<ZiweiScope, number | null>;
  state: ZiweiState;
  mode: StripeMode;
  limit: number;
  resetsAt: string;
  /** Real readers (Part D2): their prices, the approved Zi Wei readers taking requests now, and the timing. */
  reader: { prices: Record<ZiweiScope, number | null>; state: ZiweiState; readers: ReaderCard[]; acceptHours: number; deadlineHours: number; limit: number };
}

/** What the Zi Wei Ask screen shows: for an AI reading and for a real reader, the prices and whether the person can pay now. */
export async function ziweiOptions(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, stripeFor: StripeFor | null): Promise<ZiweiOptions> {
  const currency = currencyFor(country);
  const s = await getSettings(db, ["stripe_mode", "ziwei_ai_on_sale", "ai_per_person_per_day", "ziwei_reader_on_sale", "reader_per_person_per_day", "reader_accept_hours", "ziwei_reader_deadline_hours"] as const);
  const mode = s.stripe_mode;
  const day = localDay(now, tz);
  const [prices, used, usedReader, staff, profile, readers] = await Promise.all([
    db
      .select({ product: schema.price.product, spread: schema.price.spread, amount: schema.price.amountMinor, priceId: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(inArray(schema.price.product, ["ziwei_ai", "ziwei_reader"]), eq(schema.price.currency, currency), eq(schema.price.mode, mode))),
    usedToday(db, userId, day, "ai"),
    usedToday(db, userId, day, "reader"),
    mode === "test" ? isStaff(db, userId) : Promise.resolve(true),
    readProfileRow(db, userId),
    s.ziwei_reader_on_sale ? availableReaders(db, userId, true) : Promise.resolve([])
  ]);
  const priceOf = (product: "ziwei_ai" | "ziwei_reader") => (v: ZiweiScope) => prices.find((p) => p.product === product && p.spread === v && p.priceId)?.amount ?? null;
  const table = (product: "ziwei_ai" | "ziwei_reader") => Object.fromEntries(ZIWEI_SCOPES.map((v) => [v, priceOf(product)(v)])) as Record<ZiweiScope, number | null>;
  const ai = table("ziwei_ai");
  const byReader = table("ziwei_reader");
  const priced = (t: Record<ZiweiScope, number | null>) => ZIWEI_SCOPES.some((v) => t[v] !== null);
  const keys = Boolean(stripeFor?.(mode)) && staff;
  const sellable = keys && s.ziwei_ai_on_sale && priced(ai);
  const [ok, refunds, spend] = sellable ? await Promise.all([servicesReady(db, now), badRefunds(db, now), spendToday(db, now)]) : [false, 0, { spent: 0, cap: 0 }];
  const open = sellable && ok && refunds < BREAKER_AT && !(spend.spent > 0 && spend.spent >= spend.cap);
  const readerOpen = keys && s.ziwei_reader_on_sale && priced(byReader) && readers.length > 0;
  const stateOf = (isOpen: boolean, usedN: number, max: number): ZiweiState => (!profile?.sealed ? "no_chart" : !isOpen ? "paused" : usedN >= max ? "limit" : "open");
  return {
    currency,
    prices: ai,
    state: stateOf(open, used, s.ai_per_person_per_day),
    mode,
    limit: s.ai_per_person_per_day,
    resetsAt: nextLocalMidnight(now, tz).toISOString(),
    reader: {
      prices: byReader,
      state: stateOf(readerOpen, usedReader, s.reader_per_person_per_day),
      readers: readerOpen ? readers : [],
      acceptHours: s.reader_accept_hours,
      deadlineHours: s.ziwei_reader_deadline_hours,
      limit: s.reader_per_person_per_day
    }
  };
}

const OPEN_MS = 30 * 60_000;

/**
 * Starts paying for a Zi Wei reading: checks it can be sold now, seals the saved chart with today's timing onto a new
 * reading, and opens Stripe's checkout with the card only held. A question is screened for the safety stop first.
 * For a real reader (Part D2) the birth details are sealed on it too, for the reader holding it; `readerId` null is
 * "Any Zi Wei reader" (the open queue of approved Zi Wei readers).
 */
export async function startZiweiCheckout(
  deps: { db: AnyDb; stripeFor: StripeFor | null; appUrl: string; now: Date; ziweiKey: string },
  input: { userId: string; email: string; scope: ZiweiScope; question: string; timing: ZiweiTiming; detail?: ZiweiDetail | null; country: string | null; tz: string; locale: "en" | "zh"; kind?: "ai" | "reader"; readerId?: string | null; personId?: string | null }
): Promise<{ url: string } | { refused: "support" | "paused" | "limit" | "no_chart" | "reader_gone" | "person_gone" }> {
  const { db, now } = deps;
  const kind = input.kind ?? "ai";
  // A Together reading is AI only for now (readers would need to see two charts), and needs one of the person's kept charts.
  if (input.scope === "pair" && kind === "reader") return { refused: "paused" };
  const other = input.scope === "pair" ? await keptChartOf(db, deps.ziweiKey, input.userId, input.personId ?? "") : null;
  if (input.scope === "pair" && !other) return { refused: "person_gone" };
  const question = input.scope === "question" ? input.question.trim() : "";
  if (input.scope === "question" && (!question || screenQuestion(question) === "support")) return { refused: "support" };
  const all = await ziweiOptions(db, input.userId, input.country, input.tz, now, deps.stripeFor);
  const options = kind === "reader" ? all.reader : all;
  if (options.state !== "open") return { refused: options.state };
  const chosen = kind === "reader" ? (input.readerId ?? null) : null;
  if (chosen && !all.reader.readers.some((r) => r.id === chosen)) return { refused: "reader_gone" };
  const amount = options.prices[input.scope];
  const stripe = deps.stripeFor?.(all.mode);
  if (amount === null || !stripe) return { refused: "paused" };
  const [price] = await db
    .select({ id: schema.price.stripePriceId })
    .from(schema.price)
    .where(and(eq(schema.price.product, kind === "reader" ? "ziwei_reader" : "ziwei_ai"), eq(schema.price.spread, input.scope), eq(schema.price.currency, all.currency), eq(schema.price.mode, all.mode)));
  const row = await readProfileRow(db, input.userId);
  if (!price?.id || !row?.sealed) return { refused: row?.sealed ? "paused" : "no_chart" };
  const { chart, birth } = await openProfile(deps.ziweiKey, input.userId, row.sealed);

  const pr = schema.paidReading;
  const id = crypto.randomUUID();
  const day = localDay(now, input.tz);
  const [sealed, sealedBirth] = await Promise.all([sealSnapshot(deps.ziweiKey, id, { chart, timing: input.timing, asOf: day, detail: input.detail ?? null, ...(other ? { other } : {}) }), kind === "reader" ? sealBirth(deps.ziweiKey, id, birth) : Promise.resolve(null)]);
  await db.insert(pr).values({ id, userId: input.userId, kind, chosenReaderId: chosen, service: "ziwei", ziweiScope: input.scope, ziweiSealed: sealed, ziweiBirth: sealedBirth, spread: null, question, currency: all.currency, amountMinor: amount, stripeMode: all.mode, timeZone: input.tz, localDay: day, locale: input.locale, held: true, createdAt: now, progressAt: now });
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
  kind: "ai" | "reader";
  /** A real reader's reading (Part D2): the reader's approved name, timing, the reply and the one follow-up, as for tarot. */
  readerName: string | null;
  offerUntil: string | null;
  deadlineAt: string | null;
  canCancel: boolean;
  reply: Draft | null;
  followUp: { question: string | null; answer: string | null; until: string | null } | null;
  review: ReviewView | null;
}

/** A Zi Wei reading as its owner sees it. The timing palace comes from the seal, so the key is needed. */
export async function getZiweiReading(db: AnyDb, userId: string, id: string, keyHex: string | undefined, now = new Date()): Promise<ZiweiReadingView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const pr = schema.paidReading;
  const [r] = await db.select().from(pr).where(and(eq(pr.id, id), eq(pr.userId, userId), eq(pr.service, "ziwei")));
  // Zi Wei readings are the person's own, never a partner's Stars order.
  if (!r || !r.ziweiScope || r.currency === "xtr") return null;
  const snap = keyHex && r.ziweiSealed ? await openSnapshot(keyHex, r.id, r.ziweiSealed).catch(() => null) : null;
  const services = r.services as Record<string, { company: string }> | null;
  const isReader = r.kind === "reader";
  const [named] = isReader
    ? rowsOf<{ name: string | null }>(await db.execute(sql`select display_name as name from reader_profile where user_id = ${r.readerId ?? r.chosenReaderId} and approved_at is not null`))
    : [];
  const delivered = isReader && r.reply !== null && r.status !== "refunding" && r.status !== "refunded";
  return {
    id: r.id,
    // While a follow-up answer is being checked the person just sees their follow-up waiting.
    status: delivered && r.status === "checking" ? "follow_up" : r.status,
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
    palace: snap ? (snap.chart.palaces[BRANCHES.indexOf(r.ziweiScope === "chart" || r.ziweiScope === "pair" ? snap.chart.lifeBranch : (r.ziweiScope === "decade" ? snap.timing.decade : snap.timing.year).branch)]?.palace ?? null) : null,
    kind: r.kind,
    readerName: named?.name ?? null,
    offerUntil: isReader && r.offerUntil ? r.offerUntil.toISOString() : null,
    deadlineAt: isReader && r.deadlineAt ? r.deadlineAt.toISOString() : null,
    canCancel: isReader && (r.status === "offered" || r.status === "queued") && r.readerId === null,
    reply: delivered ? (r.reply as Draft) : null,
    followUp: delivered ? { question: r.followUpQuestion, answer: r.status === "answered" ? r.followUpAnswer : null, until: r.followUpUntil ? r.followUpUntil.toISOString() : null } : null,
    review: delivered ? await reviewView(db, userId, r.id, now) : null
  };
}

/** The person's Zi Wei readings, newest first, for the Chart page (paid or being written; refunds shown as such). */
export async function listZiweiReadings(db: AnyDb, userId: string) {
  const pr = schema.paidReading;
  const rows = await db
    .select({ id: pr.id, status: pr.status, scope: pr.ziweiScope, question: pr.question, localDay: pr.localDay })
    .from(pr)
    .where(and(eq(pr.userId, userId), eq(pr.service, "ziwei"), notInArray(pr.status, ["awaiting_payment", "expired"])))
    .orderBy(desc(pr.createdAt))
    .limit(20);
  return rows.map((r) => ({ ...r, question: r.question.length > 80 ? `${r.question.slice(0, 79)}…` : r.question }));
}
