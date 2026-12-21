import { and, eq, gte, inArray, rowsOf, schema, sql, type AnyDb } from "@astro/db";
import { localDay, nextLocalMidnight } from "@astro/draw";
import { createCheckoutSession, expireCheckoutSession, getSettings, HttpError, retrieveCheckoutSession, spendToday, StripeError, type StripeConfig } from "@astro/server";
import type { StripeMode } from "@astro/db/schema";
import { drawDeckShape, deckOfferedSql } from "../deck-choice";
import { getReading, newDecks, type Reading } from "../draw/service";
import { currencyFor, type Currency } from "./money";
import type { Draft } from "./replies";
import { screenQuestion } from "./screen";
import { aiReady, badRefunds, BREAKER_AT, servicesReady } from "./services";
import { challengeView, type ChallengeView } from "./challenge";
import { reviewView, type ReviewView } from "../reviews";
import { handOff, noNotify, type Notify } from "./reader/desk";
import { checkoutGuidance, guidanceDrawnSql, guidanceTag, guidanceTagSql, paidGuidance, readsOracle, sealPaidGuidance } from "./guidance";
import { guidanceView, type GuidanceView } from "../draw/guidance";
import type { GuidanceSeal } from "@astro/cards";
import { availableReaders, readerAvailable, readerOptions, usedToday } from "./reader/checkout";
import { reverseEarning } from "./reader/earnings";
import type { Send, StripeFor } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Celtic Cross (professional reader plan, Part 5) is AI tarot only, picked by the person, with no guidance card. */
export type Spread = "one" | "three" | "celtic";

/**
 * One thing a paid reading needs before it can be sold, met or not. Only staff are sent these, and only while paused,
 * so they can see what's missing; never a secret's value, just whether it's there.
 */
export type PauseCheck = { id: "mode" | "keys" | "prices" | "on_sale" | "ai" | "safety" | "cap" | "readers"; ok: boolean; spent?: number; cap?: number };

export interface AskOptions {
  currency: Currency;
  prices: { one: number | null; three: number | null; celtic?: number | null };
  state: "open" | "paused" | "limit";
  /** The Stripe mode selling now. In test mode only staff can buy, so the Ask form can say "use a test card". */
  mode: StripeMode;
  limit: number;
  /** When the daily limit resets: the next local midnight. */
  resetsAt: string;
  /** Staff only, while paused: what's met and what's missing. */
  checks?: PauseCheck[];
}

const OPEN_MS = 30 * 60_000;

export { aiReady };

/** What the Ask screen shows: the person's currency, the price per spread, and whether they can pay now. */
/**
 * What the Ask screen shows for an AI reading. `limit: "own"` is for AI readings of own-deck draws, which have their
 * own daily limit (own_ai_per_person_per_day) and don't count toward Ask's.
 */
export async function askOptions(db: AnyDb, userId: string, country: string | null, tz: string, now: Date, stripeFor: StripeFor | null, limit: "ask" | "own" = "ask"): Promise<AskOptions> {
  const currency = currencyFor(country);
  const day = localDay(now, tz);
  const { stripe_mode: mode } = await getSettings(db, ["stripe_mode"] as const);
  const paidReady = Boolean(stripeFor?.(mode));
  const [settings, prices, used, staffUser] = await Promise.all([
    getSettings(db, ["ai_reading_on_sale", "ai_per_person_per_day", "own_ai_per_person_per_day"] as const),
    db
      .select({ spread: schema.price.spread, amountMinor: schema.price.amountMinor, stripePriceId: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, "ai_reading"), eq(schema.price.currency, currency), eq(schema.price.mode, mode))),
    usedToday(db, userId, day, limit === "own" ? "own" : "ai"),
    isStaff(db, userId)
  ]);
  const staff = mode === "test" ? staffUser : true;
  // The AI check costs a few queries, so it's skipped when nothing could be sold anyway, unless staff need the list.
  const [servicesOk, refunds, spend] = paidReady || staffUser ? await Promise.all([servicesReady(db, now), badRefunds(db, now), spendToday(db, now)]) : [false, 0, { spent: 0, cap: 0 }];
  const safe = refunds < BREAKER_AT;
  const underCap = !(spend.spent > 0 && spend.spent >= spend.cap);
  const ready = servicesOk && safe && underCap;
  const priceOf = (s: Spread) => prices.find((p) => p.spread === s && p.stripePriceId)?.amountMinor ?? null;
  const max = limit === "own" ? settings.own_ai_per_person_per_day : settings.ai_per_person_per_day;
  const priced = priceOf("one") !== null || priceOf("three") !== null;
  const open = paidReady && staff && settings.ai_reading_on_sale && ready && priced;
  const checks: PauseCheck[] = [{ id: "mode", ok: true }, { id: "keys", ok: paidReady }, { id: "prices", ok: priced }, { id: "on_sale", ok: settings.ai_reading_on_sale }, { id: "ai", ok: servicesOk }, { id: "safety", ok: safe }, { id: "cap", ok: underCap, spent: spend.spent, cap: spend.cap }];
  return { currency, prices: { one: priceOf("one"), three: priceOf("three"), celtic: priceOf("celtic") }, state: !open ? "paused" : used >= max ? "limit" : "open", limit: max, resetsAt: nextLocalMidnight(now, tz).toISOString(), mode, ...(!open && staffUser ? { checks } : {}) };
}

/** Ask's Read with (spec 2026-12-20 §4): whether Oracle readings are offered, and the way last bought. */
export async function askReadMode(db: AnyDb, userId: string): Promise<{ oracleOffered: boolean; remembered: "tarot" | "oracle" }> {
  const [[u], s] = await Promise.all([db.select({ mode: schema.user.paidReadMode }).from(schema.user).where(eq(schema.user.id, userId)), getSettings(db, ["oracle_readings"] as const)]);
  return { oracleOffered: s.oracle_readings, remembered: u?.mode ?? "tarot" };
}

/** Owner, admin or moderator: the people who may buy while Stripe is in test mode. */
export async function isStaff(db: AnyDb, userId: string): Promise<boolean> {
  const rows = await db.select({ role: schema.staffRole.role }).from(schema.staffRole).where(and(eq(schema.staffRole.userId, userId), sql`${schema.staffRole.revokedAt} is null`));
  return rows.length > 0;
}

export interface CheckoutInput {
  userId: string;
  email: string;
  question: string;
  spread: Spread;
  country: string | null;
  tz: string;
  /** The person's language when buying: the AI writes the reading in it. */
  locale?: "en" | "zh";
  /** A real reader instead of AI (default AI). */
  kind?: "ai" | "reader";
  /** The reader the person chose, or none for anyone. Reader readings only. */
  readerId?: string | null;
  /** Who picks the cards. Reader readings only; AI readings are always picked by the person. */
  pickedBy?: "person" | "reader";
  /** An AI reading of a draw the person logged from their own deck (Plan 5 Part 1): its cards are already drawn. */
  ownDrawId?: string;
  /** Where leaving Stripe without paying returns to (an app path); the Ask tab when not given. */
  backTo?: string;
  /** A guidance card (spec 2026-12-09 §6.4): AI readings give its role; a chosen oracle reader's give none (they set it). */
  guidance?: { role: GuidanceSeal | null } | null;
  /** Tarot (default) or Oracle (spec 2026-12-20 §7): Astro Oracle cards alone, or an own oracle deck's logged cards. */
  service?: "tarot" | "oracle";
}

/**
 * Starts paying for one question: checks it can be sold right now, saves the reading at the price for the person's
 * currency, and opens Stripe's checkout for it. An open checkout for the same question and spread is reused; one for
 * a different question is closed at Stripe first, so only one can ever be paid.
 */
export async function startCheckout(
  deps: { db: AnyDb; stripeFor: StripeFor | null; appUrl: string; now: Date },
  input: CheckoutInput
): Promise<{ url: string } | { refused: "support" | "paused" | "limit" | "reader_unavailable" | "oracle_off" | "no_oracle_readers" }> {
  const { db, now } = deps;
  const question = input.question.trim();
  if (screenQuestion(question) === "support") return { refused: "support" };
  const kind = input.kind ?? "ai";
  const ownDraw = input.ownDrawId ?? null;
  if (ownDraw && kind !== "ai") return { refused: "paused" };
  const chosen = kind === "reader" ? (input.readerId ?? null) : null;
  const pickedBy = kind === "reader" ? (input.pickedBy ?? "person") : "person";
  const service = input.service ?? "tarot";
  if (input.spread === "celtic" && (kind !== "ai" || service !== "tarot" || ownDraw || input.guidance)) throw new HttpError(422, "celtic_ai_only");
  if (service === "oracle") {
    // An Oracle reading (spec 2026-12-20 §7): the person always draws its cards, and it carries no guidance card.
    if (pickedBy !== "person") throw new HttpError(422, "oracle_picked_by");
    if (input.guidance) throw new HttpError(422, "guidance_role");
    // Own oracle logs stay readable with the switch off; new Astro Oracle readings don't.
    if (!ownDraw && !(await getSettings(db, ["oracle_readings"] as const)).oracle_readings) return { refused: "oracle_off" };
    if (kind === "reader" && !(await oracleReaderFree(db, input.userId, chosen))) return { refused: chosen ? "reader_unavailable" : "no_oracle_readers" };
  }
  const product = kind === "reader" ? "reader_reading" : "ai_reading";
  const options = kind === "reader" ? await readerOptions(db, input.userId, input.country, input.tz, now, deps.stripeFor, isStaff) : await askOptions(db, input.userId, input.country, input.tz, now, deps.stripeFor, ownDraw ? "own" : "ask");
  if (options.state !== "open") return { refused: options.state };
  // Checked again here: the reader may have stopped taking requests since the Ask screen loaded.
  if (chosen && (chosen === input.userId || !(await readerAvailable(db, chosen)))) return { refused: "reader_unavailable" };
  // An own-deck draw brings its own guidance card, logged with it.
  if (ownDraw && input.guidance) throw new HttpError(422, "guidance_role");
  // Ask's way to read is kept for next time (spec 2026-12-20 §4); an own-deck reading isn't Ask's choice.
  if (!ownDraw) await db.update(schema.user).set({ paidReadMode: service }).where(and(eq(schema.user.id, input.userId), sql`${schema.user.paidReadMode} <> ${service}`));
  const guidance = ownDraw || service === "oracle" ? undefined : await checkoutGuidance(db, { userId: input.userId, kind, readerId: chosen, guidance: input.guidance });
  const stripe = deps.stripeFor?.(options.mode);
  if (!stripe) return { refused: "paused" };
  const amount = (options.prices as Record<Spread, number | null | undefined>)[input.spread] ?? null;
  if (amount === null) return { refused: "paused" };

  const open = await db
    .select({
      id: schema.paidReading.id,
      question: schema.paidReading.question,
      spread: schema.paidReading.spread,
      sessionId: schema.paidReading.stripeSessionId,
      currency: schema.paidReading.currency,
      mode: schema.paidReading.stripeMode,
      kind: schema.paidReading.kind,
      pickedBy: schema.paidReading.pickedBy,
      chosen: schema.paidReading.chosenReaderId,
      draw: schema.paidReading.drawSessionId,
      service: schema.paidReading.service,
      guidance: guidanceTagSql
    })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.userId, input.userId), eq(schema.paidReading.status, "awaiting_payment"), gte(schema.paidReading.createdAt, new Date(now.getTime() - OPEN_MS))));
  for (const o of open) {
    if (o.sessionId && o.question === question && o.spread === input.spread && o.currency === options.currency && o.mode === options.mode && o.kind === kind && o.pickedBy === pickedBy && o.chosen === chosen && o.draw === ownDraw && o.service === service && o.guidance === guidanceTag(guidance)) {
      const reused = await reuse(stripe, o.sessionId);
      if (reused) return { url: reused };
    }
    if (o.sessionId) {
      // An older checkout is closed with its own mode's key; without it, it can't be closed, so no second checkout.
      const own = deps.stripeFor?.(o.mode);
      if (!own) return { refused: "paused" };
      try {
        await expireCheckoutSession(own, o.sessionId);
      } catch (e) {
        // Already completed or already closed: leave it to the webhook; never offer a second payment beside it.
        if (!(e instanceof StripeError)) throw e;
        if (e.code !== "checkout_session_expired" && e.status !== 404) return { refused: "paused" };
      }
    }
    await db.update(schema.paidReading).set({ status: "expired", progressAt: now }).where(and(eq(schema.paidReading.id, o.id), eq(schema.paidReading.status, "awaiting_payment")));
  }

  const priceId = (
    await db
      .select({ id: schema.price.stripePriceId })
      .from(schema.price)
      .where(and(eq(schema.price.product, product), eq(schema.price.spread, input.spread), eq(schema.price.currency, options.currency), eq(schema.price.mode, options.mode)))
  )[0]?.id;
  if (!priceId) return { refused: "paused" };
  const [row] = await db
    .insert(schema.paidReading)
    .values({ userId: input.userId, kind, pickedBy, chosenReaderId: chosen, drawSessionId: ownDraw, service, spread: input.spread, question, currency: options.currency, amountMinor: amount, stripeMode: options.mode, timeZone: input.tz, localDay: localDay(now, input.tz), locale: input.locale ?? "en", held: true, createdAt: now, progressAt: now })
    .returning({ id: schema.paidReading.id });
  const id = row!.id;
  // Sealed before payment, like the tarot's decks are once paid: the shuffle is fixed before anyone can see it.
  if (guidance !== undefined) await sealPaidGuidance(db, id, guidance);
  const session = await createCheckoutSession(
    stripe,
    {
      mode: "payment",
      line_items: [{ price: priceId, quantity: 1 }],
      client_reference_id: id,
      metadata: { reading_id: id },
      // The card is only held now and charged once the reading is delivered; a reading that fails first lets the
      // hold go, so there's no refund to pay a fee on. Cards only: they're what can be held.
      allowed_payment_method_types: ["card"],
      payment_intent_data: { capture_method: "manual", metadata: { reading_id: id } },
      customer_email: input.email,
      success_url: `${deps.appUrl}/ask/${id}`,
      cancel_url: `${deps.appUrl}${input.backTo ?? "/ask?cancelled=1"}`,
      expires_at: Math.floor(now.getTime() / 1000) + OPEN_MS / 1000
    },
    `checkout-${id}`
  );
  await db.update(schema.paidReading).set({ stripeSessionId: session.id }).where(eq(schema.paidReading.id, id));
  return { url: session.url ?? "" };
}

/**
 * An Oracle reading's reader (spec 2026-12-20 §7): the chosen one must be available and read oracle cards; "any oracle
 * reader" needs at least one such reader taking requests, so nobody pays for a request no one can take.
 */
async function oracleReaderFree(db: AnyDb, userId: string, chosen: string | null): Promise<boolean> {
  if (chosen) return chosen !== userId && (await readerAvailable(db, chosen)) && (await readsOracle(db, chosen));
  return (await availableReaders(db, userId)).some((r) => r.readsOracle);
}

/** The checkout page of an open session, if Stripe still has it open. */
async function reuse(cfg: StripeConfig, sessionId: string): Promise<string | null> {
  try {
    const s = await retrieveCheckoutSession(cfg, sessionId);
    return s.payment_status !== "paid" && s.url ? s.url : null;
  } catch {
    return null;
  }
}

/* ---------- After payment ---------- */

/** What Stripe says about a completed checkout. */
export interface PaidSession {
  id: string;
  amount_total?: number | null;
  currency?: string | null;
  payment_intent?: string | null;
}

/**
 * The "paid" step: checks Stripe charged exactly what the reading was created with, then in one statement marks it
 * `picking` and saves its sealed decks. Acts only on a reading still waiting for payment (or one Astro closed), so
 * Stripe's retries and late events never repeat it. A mismatched amount is refunded at once.
 */
export async function markPaid(db: AnyDb, send: Send, readingId: string, session: PaidSession, now: Date, mode: StripeMode, notify: Notify = noNotify): Promise<"picking" | "routed" | "writing" | "already" | "mismatch" | "refused" | "missing"> {
  if (!UUID.test(readingId)) return "missing";
  const [r] = await db
    .select({
      status: schema.paidReading.status,
      amountMinor: schema.paidReading.amountMinor,
      currency: schema.paidReading.currency,
      spread: schema.paidReading.spread,
      sessionId: schema.paidReading.stripeSessionId,
      mode: schema.paidReading.stripeMode,
      kind: schema.paidReading.kind,
      pickedBy: schema.paidReading.pickedBy,
      drawSessionId: schema.paidReading.drawSessionId,
      service: schema.paidReading.service,
      chosen: schema.paidReading.chosenReaderId,
      // The person's deck and the Astro Marseille switch, read with the reading (no extra round trip).
      userDeck: sql<string | null>`(select deck from "user" where id = ${schema.paidReading.userId})`,
      deckOffered: deckOfferedSql,
      guidance: guidanceTagSql,
      // A real reader's guidance card needs its chosen reader to still read oracle cards (spec §10).
      readsOracle: sql<boolean>`coalesce((select reads_oracle from reader_profile where user_id = "paid_reading"."chosen_reader_id"), false)`
    })
    .from(schema.paidReading)
    .where(eq(schema.paidReading.id, readingId));
  // A payment counts only in the mode the reading was created in: a test payment never pays a live reading.
  if (!r || r.sessionId !== session.id || r.mode !== mode) return "missing";
  if (r.status !== "awaiting_payment" && r.status !== "expired") return "already";
  const pi = session.payment_intent ?? null;
  const refuse = async (reason: "amount_mismatch" | "oracle_off") => {
    const moved = await db
      .update(schema.paidReading)
      .set({ status: "refunding", refundReason: reason, paymentIntent: pi, paidAt: now, progressAt: now })
      .where(and(eq(schema.paidReading.id, readingId), inArray(schema.paidReading.status, ["awaiting_payment", "expired"])))
      .returning({ id: schema.paidReading.id });
    if (moved.length) await send({ readingId, step: "refund", tries: 0 });
    return moved.length > 0;
  };
  if (session.amount_total !== r.amountMinor || session.currency?.toLowerCase() !== r.currency) {
    if (await refuse("amount_mismatch")) console.error("astro-api: paid amount mismatch", readingId);
    return "mismatch";
  }
  // A Zi Wei reading has no cards to pick: a real reader's goes straight to Zi Wei readers (Part D2) …
  if (r.service === "ziwei" && r.kind === "reader") return (await handOff(db, notify, readingId, "awaiting_payment", now, { paymentIntent: pi })) ? "routed" : "already";
  // … and an AI one straight to writing.
  if (r.service === "ziwei") {
    const moved = await db
      .update(schema.paidReading)
      .set({ status: "writing", step: "write", tries: 0, paidAt: now, progressAt: now, paymentIntent: pi })
      .where(and(eq(schema.paidReading.id, readingId), inArray(schema.paidReading.status, ["awaiting_payment", "expired"])))
      .returning({ id: schema.paidReading.id });
    if (!moved.length) return "already";
    await send({ readingId, step: "write", tries: 0 });
    return "writing";
  }
  // The chosen reader stopped reading oracle cards after checkout: refunded at once and told why (never changed silently).
  // An Oracle reading for "any oracle reader" has no one chosen: the queue only shows it to oracle readers.
  if (r.kind === "reader" && (r.guidance || (r.service === "oracle" && r.chosen)) && r.readsOracle !== true) return (await refuse("oracle_off")) ? "refused" : "already";
  // The reader picks the tarot but there's a guidance card: the person draws it first, then the request goes to readers.
  if (r.kind === "reader" && r.pickedBy === "reader" && r.guidance) {
    const moved = await db
      .update(schema.paidReading)
      .set({ status: "picking", paidAt: now, progressAt: now, paymentIntent: pi })
      .where(and(eq(schema.paidReading.id, readingId), inArray(schema.paidReading.status, ["awaiting_payment", "expired"])))
      .returning({ id: schema.paidReading.id });
    return moved.length ? "picking" : "already";
  }
  // The reader picks the cards: no sealed decks yet (the reader draws them), the request goes straight to readers.
  if (r.kind === "reader" && r.pickedBy === "reader") return (await handOff(db, notify, readingId, "awaiting_payment", now, { paymentIntent: pi })) ? "routed" : "already";
  // An AI reading of an own-deck draw: the cards are already there, so it's paid and straight to writing.
  if (r.kind === "ai" && r.drawSessionId) {
    const moved = await db
      .update(schema.paidReading)
      .set({ status: "picking", paidAt: now, progressAt: now, paymentIntent: pi })
      .where(and(eq(schema.paidReading.id, readingId), inArray(schema.paidReading.status, ["awaiting_payment", "expired"])))
      .returning({ id: schema.paidReading.id });
    if (!moved.length) return "already";
    await cardsPicked(db, send, notify, readingId, now);
    return "writing";
  }
  const { reversal_rate: rate } = await getSettings(db, ["reversal_rate"] as const);
  const oracle = r.service === "oracle";
  // An AI reading uses the person's chosen deck, as their own draws do; a reader's reading stays on the Astro deck (§8.2).
  // An Oracle reading draws from Astro Oracle, always upright.
  const tarotDeck = r.kind === "ai" ? drawDeckShape([{ deck: r.userDeck, offered: r.deckOffered }]) : "astro";
  const deck = oracle ? "astro_oracle" : tarotDeck;
  const drawSpread = oracle ? (r.spread === "three" ? "oracle_three" : "oracle_one") : (r.spread ?? "one");
  const decks = JSON.stringify(await newDecks(drawSpread, oracle ? 0 : rate, tarotDeck));
  const sid = crypto.randomUUID();
  const done = rowsOf<{ session_id: string }>(
    await db.execute(sql`
      with r as (
        update paid_reading set status = 'picking', paid_at = ${now.toISOString()}::timestamptz, progress_at = ${now.toISOString()}::timestamptz,
          payment_intent = ${pi}, draw_session_id = ${sid}::uuid
        where id = ${readingId}::uuid and status in ('awaiting_payment', 'expired')
        returning user_id, time_zone, local_day
      ), s as (
        insert into draw_session (id, user_id, spread, local_day, time_zone, status, kind, deck, created_at)
        select ${sid}::uuid, user_id, ${drawSpread}, local_day, time_zone, 'picking', 'paid', ${deck}, ${now.toISOString()}::timestamptz from r
        returning id
      )
      insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint)
      select s.id, x.stage, x."order", x.orientations, x.salt, x.fingerprint
      from s, jsonb_to_recordset(${decks}::text::jsonb) as x(stage text, "order" text[], orientations text[], salt text, fingerprint text)
      returning session_id`)
  );
  return done.length ? "picking" : "already";
}

/**
 * When the person is back from Stripe and the webhook hasn't arrived: asks Stripe about the checkout, at most once
 * every 10 seconds per reading, and applies the same "paid" step.
 */
export async function confirmFromStripe(deps: { db: AnyDb; stripeFor: StripeFor; send: Send; now: Date; notify?: Notify }, readingId: string): Promise<void> {
  const { db, now } = deps;
  const claimed = await db
    .update(schema.paidReading)
    .set({ confirmCheckedAt: now })
    .where(
      and(
        eq(schema.paidReading.id, readingId),
        eq(schema.paidReading.status, "awaiting_payment"),
        sql`(${schema.paidReading.confirmCheckedAt} is null or ${schema.paidReading.confirmCheckedAt} < ${new Date(now.getTime() - 10_000).toISOString()}::timestamptz)`
      )
    )
    .returning({ sessionId: schema.paidReading.stripeSessionId, mode: schema.paidReading.stripeMode });
  const sessionId = claimed[0]?.sessionId;
  const mode = claimed[0]?.mode;
  const stripe = mode ? deps.stripeFor(mode) : null;
  if (!sessionId || !mode || !stripe) return;
  const s = await retrieveCheckoutSession(stripe, sessionId).catch(() => null);
  if (s?.payment_status === "paid") await markPaid(db, deps.send, readingId, s, now, mode, deps.notify);
}

/** Stripe closed an unpaid checkout. */
export async function markExpired(db: AnyDb, readingId: string, sessionId: string, now: Date): Promise<void> {
  if (!UUID.test(readingId)) return;
  await db
    .update(schema.paidReading)
    .set({ status: "expired", progressAt: now })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.stripeSessionId, sessionId), eq(schema.paidReading.status, "awaiting_payment")));
}

/** Stripe confirmed a refund (ours, or one made in Stripe's dashboard). A reader's earning for it is taken back. */
export async function markRefunded(db: AnyDb, paymentIntent: string, refundId: string | null, now: Date): Promise<void> {
  const done = await db
    .update(schema.paidReading)
    .set({ status: "refunded", refundedAt: now, progressAt: now, refundId: sql`coalesce(${schema.paidReading.refundId}, ${refundId})`, refundReason: sql`coalesce(${schema.paidReading.refundReason}, 'manual')` })
    .where(and(eq(schema.paidReading.paymentIntent, paymentIntent), sql`${schema.paidReading.status} <> 'refunded'`))
    .returning({ id: schema.paidReading.id, kind: schema.paidReading.kind });
  for (const r of done) if (r.kind === "reader") await reverseEarning(db, r.id, now);
}

type PaidStatus = (typeof schema.PAID_STATUSES)[number];

/** A paid reading as its owner sees it. Never another person's. */
export interface PaidView {
  id: string;
  status: PaidStatus;
  /** Tarot, or Oracle (spec 2026-12-20 §7). */
  service: "tarot" | "oracle";
  spread: Spread;
  question: string;
  currency: Currency;
  amount: number;
  createdAt: string;
  step: string | null;
  revised: boolean;
  draft: Draft | null;
  checkedBy: { writer: string; checker1: string; checker2: string } | null;
  refundReason: string | null;
  problemReported: boolean;
  /** False while the card is only held (and for good if the hold was let go): nothing has been taken. */
  charged: boolean;
  reading: Reading | null;
  kind: "ai" | "reader";
  /** Reader readings: the reader's approved name (the one chosen, while it's offered to them). */
  readerName: string | null;
  pickedBy: "person" | "reader";
  /** Where the cards came from: Astro's sealed deck, or a reader's or the person's own deck (which Astro can't verify). */
  drawSource: "sealed" | "reader_deck" | "own_deck" | null;
  offerUntil: string | null;
  deadlineAt: string | null;
  /** True while no reader has taken it: the person can cancel for a full refund. */
  canCancel: boolean;
  /** The reader's reply, once delivered. */
  reply: Draft | null;
  /** Once a reader reading is delivered: the one follow-up (null question = not asked yet) and its deadline to ask. */
  followUp: { question: string | null; answer: string | null; until: string | null } | null;
  /** Ready AI readings: "Challenge this reading" (Plan 5 Part 3). */
  challenge: ChallengeView | null;
  /** Delivered reader readings: the person's review of the reader (Plan 5 Part 3). */
  review: ReviewView | null;
  /**
   * The guidance card (spec 2026-12-09 §6.4), if the reading has one. Its shuffle shows only once drawn; a real
   * reader's role shows only once the reading is delivered.
   */
  guidance: GuidanceView | null;
  /** An AI reading of a logged own oracle deck draw (spec 2026-12-20 §8): the cards as the person typed them. */
  ownOracle?: { cardName: string; message: string | null }[];
}

export async function getPaidReading(db: AnyDb, userId: string, id: string, now = new Date()): Promise<PaidView | null> {
  if (!UUID.test(id)) return null;
  const [r] = await db
    .select()
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.id, id), eq(schema.paidReading.userId, userId), inArray(schema.paidReading.service, ["tarot", "oracle"])))
    // The person's own reading, so never a partner's Stars order (those have no person here).
    .then((rows) => rows.flatMap((x) => (x.currency === "xtr" ? [] : [{ ...x, userId, currency: x.currency }])));
  if (!r?.spread) return null;
  const services = r.services as Record<string, { company: string }> | null;
  const reading = r.drawSessionId ? await getReading(db, { kind: "user", userId, timeZone: r.timeZone }, r.drawSessionId).catch(() => null) : null;
  const isReader = r.kind === "reader";
  const extra = isReader || r.drawSessionId
    ? rowsOf<{ name: string | null; source: "sealed" | "reader_deck" | "own_deck" | null }>(
        await db.execute(sql`select (select display_name from reader_profile where user_id = ${r.readerId ?? r.chosenReaderId} and approved_at is not null) as name,
          (select source from draw_session where id = ${r.drawSessionId}) as source`)
      )[0]
    : undefined;
  const delivered = isReader && r.reply !== null && r.status !== "refunding" && r.status !== "refunded";
  const g = guidanceView(await paidGuidance(db, r.id));
  const ownOracle =
    r.service === "oracle" && reading?.spread === "oracle_own" && r.drawSessionId
      ? await db.select({ cardName: schema.ownOracleCard.cardName, message: schema.ownOracleCard.message }).from(schema.ownOracleCard).where(eq(schema.ownOracleCard.sessionId, r.drawSessionId)).orderBy(schema.ownOracleCard.position)
      : null;
  const guidance = g && isReader && !delivered ? { ...g, role: null } : g;
  // While a follow-up answer is being checked the person just sees their follow-up waiting.
  const status = isReader && delivered && r.status === "checking" ? "follow_up" : r.status;
  return {
    id: r.id,
    status,
    service: r.service === "oracle" ? "oracle" : "tarot",
    spread: r.spread,
    question: r.question,
    currency: r.currency,
    amount: r.amountMinor,
    createdAt: r.createdAt.toISOString(),
    step: r.step,
    revised: r.revised,
    draft: r.status === "ready" ? (r.draft as Draft | null) : null,
    checkedBy: r.status === "ready" && services ? { writer: services.writer?.company ?? "", checker1: services.checker_1?.company ?? "", checker2: services.checker_2?.company ?? "" } : null,
    refundReason: r.refundReason,
    problemReported: r.problem !== null,
    charged: !r.held || r.capturedAt !== null,
    reading,
    kind: r.kind,
    readerName: extra?.name ?? null,
    pickedBy: r.pickedBy,
    drawSource: extra?.source ?? null,
    offerUntil: isReader && r.offerUntil ? r.offerUntil.toISOString() : null,
    deadlineAt: isReader && r.deadlineAt ? r.deadlineAt.toISOString() : null,
    canCancel: isReader && (r.status === "offered" || r.status === "queued") && r.readerId === null,
    reply: delivered ? (r.reply as Draft) : null,
    followUp: delivered ? { question: r.followUpQuestion, answer: r.status === "answered" ? r.followUpAnswer : null, until: r.followUpUntil ? r.followUpUntil.toISOString() : null } : null,
    challenge: await challengeView(db, r, now),
    review: delivered ? await reviewView(db, userId, r.id, now) : null,
    guidance,
    ...(ownOracle ? { ownOracle } : {})
  };
}

/* ---------- Picking ---------- */

/** The draw behind a paid reading, if the reading is its owner's and has been paid for. */
export async function paidDraw(db: AnyDb, userId: string, id: string): Promise<{ status: PaidStatus; drawSessionId: string | null; timeZone: string } | null> {
  if (!UUID.test(id)) return null;
  const [r] = await db
    .select({ status: schema.paidReading.status, drawSessionId: schema.paidReading.drawSessionId, timeZone: schema.paidReading.timeZone })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.id, id), eq(schema.paidReading.userId, userId)));
  return r ?? null;
}

/** Once the person has picked every card (and the guidance card, if any): an AI reading starts writing, a reader reading goes to its reader. */
export async function cardsPicked(db: AnyDb, send: Send, notify: Notify, readingId: string, now: Date): Promise<boolean> {
  return (await startWriting(db, send, readingId, now)) || handOff(db, notify, readingId, "picking", now);
}

/**
 * Once every card is picked: moves the reading to writing (only from picking, so a repeated final pick starts it
 * once) and queues the first step. False if it had already started.
 */
export async function startWriting(db: AnyDb, send: Send, readingId: string, now: Date): Promise<boolean> {
  const moved = await db
    .update(schema.paidReading)
    .set({ status: "writing", step: "write", tries: 0, pickedAt: now, progressAt: now })
    .where(and(eq(schema.paidReading.id, readingId), eq(schema.paidReading.status, "picking"), eq(schema.paidReading.kind, "ai"), guidanceDrawnSql('"paid_reading"."id"')))
    .returning({ id: schema.paidReading.id });
  if (!moved.length) return false;
  await send({ readingId, step: "write", tries: 0 });
  return true;
}

/* ---------- After the reading ---------- */

/**
 * True while one of the person's paid readings is still on its way: being picked, written, refunded, or with a reader
 * (waiting, held, checked, or answering the follow-up). Deleting the account would strand it.
 */
export async function paidInProgress(db: AnyDb, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.paidReading.id })
    .from(schema.paidReading)
    .where(and(eq(schema.paidReading.userId, userId), inArray(schema.paidReading.status, ["picking", "writing", "refunding", "offered", "queued", "claimed", "reader_picking", "checking", "follow_up"])))
    .limit(1);
  return rows.length > 0;
}

/**
 * The person cancels a reader reading no reader has taken yet (offered or queued): a full refund. One
 * compare-and-set, so a reader claiming at the same moment and a cancel can't both win.
 */
export async function cancelWaiting(db: AnyDb, send: Send, userId: string, readingId: string, now: Date): Promise<void> {
  if (!UUID.test(readingId)) throw new HttpError(404, "not_found");
  const pr = schema.paidReading;
  const moved = await db
    .update(pr)
    .set({ status: "refunding", refundReason: "cancelled", offerUntil: null, step: null, progressAt: now })
    .where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "reader"), inArray(pr.status, ["offered", "queued"]), sql`${pr.readerId} is null`))
    .returning({ id: pr.id });
  if (!moved.length) {
    const [mine] = await db.select({ id: pr.id }).from(pr).where(and(eq(pr.id, readingId), eq(pr.userId, userId)));
    throw new HttpError(mine ? 409 : 404, mine ? "taken" : "not_found");
  }
  await send({ readingId, step: "refund", tries: 0 });
}

export type ProblemKind = "not_my_question" | "wrong_cards" | "upsetting" | "other";

/** Saves the person's one problem report on a ready reading. "missing" if not theirs, "closed" if not ready or already reported. */
export async function reportProblem(db: AnyDb, userId: string, id: string, problem: { kind: ProblemKind; note?: string }, now: Date): Promise<"ok" | "missing" | "closed"> {
  if (!UUID.test(id)) return "missing";
  const saved = await db
    .update(schema.paidReading)
    .set({ problem: { kind: problem.kind, note: problem.note?.trim() || null, at: now.toISOString() } })
    .where(and(eq(schema.paidReading.id, id), eq(schema.paidReading.userId, userId), eq(schema.paidReading.status, "ready"), sql`${schema.paidReading.problem} is null`))
    .returning({ id: schema.paidReading.id });
  if (saved.length) return "ok";
  return (await paidDraw(db, userId, id)) ? "closed" : "missing";
}
