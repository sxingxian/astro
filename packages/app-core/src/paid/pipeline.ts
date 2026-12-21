import { emailWording } from "../copy";
import { captureReading } from "./capture";
import { and, eq, schema, sql, type AnyDb } from "@astro/db";
import { emailSpread, readerFlaggedEmail, readingReadyEmail, type Mail, type WorkersAi } from "@astro/server";
import { drawnCards, drawnGuidance, isOwnDeck } from "./cards";
import { runChallengeStep } from "./challenge";
import { checker1Prompt, checker2Prompt, revisePrompt, screenPrompt, writerPrompt } from "./prompts";
import { tellPartner, type TellPartner } from "./partner";
import { deliver, deliverAnswer } from "./reader/reply";
import { performRefund, requestRefund, type RefundReason } from "./refund";
import { parseCheck, parseDraft, type Draft } from "./replies";
import { call, choose, coolDown, failedTry, fallback, MAX_TRIES, nextTry, serviceRow, type Role, type Services } from "./services";
import type { Send, SendMany, StepMessage, StripeFor } from "./types";
import { openSnapshot } from "./ziwei";
import { ziweiPrompt, ziweiScreenPrompt } from "./ziwei-prompts";

export type { StepMessage } from "./types";

export interface PipelineDeps {
  db: AnyDb;
  fetch: typeof fetch;
  now: () => Date;
  masterKey: string;
  gatewayUrl: string;
  /** The Worker's Workers AI binding (env.AI), for services of that type. */
  ai?: WorkersAi;
  send: Send;
  /** Several messages in one queue call; the sweep uses it so a run stays a handful of calls. */
  sendMany: SendMany;
  mail: (m: Mail) => Promise<void>;
  appUrl: string;
  stripeFor: StripeFor;
  /** Tells the partner (Metadosi) that one of its orders is ready or refunded; missing when no partner is linked. */
  tellPartner?: TellPartner;
  /** ZIWEI_DATA_KEY: opens a Zi Wei reading's sealed chart. Without it Zi Wei readings can't be written (refunded). */
  ziweiKey?: string;
}

type Checks = Partial<Record<"check_1" | "check_2", { pass: boolean; issues: string[] }>>;

export const ROLE_OF: Record<Exclude<StepMessage["step"], "refund">, Role> = { write: "writer", revise: "writer", check_1: "checker_1", check_2: "checker_2", screen_1: "checker_1", screen_2: "checker_2" };

/**
 * One queue message: one step of one reading. Does nothing unless the reading is still at exactly this step and try
 * (a duplicate or late message changes nothing). Each step makes one AI call and saves its result before queuing
 * the next, so every run stays small.
 */
export async function runStep(deps: PipelineDeps, msg: StepMessage): Promise<void> {
  if (msg.challenge) return runChallengeStep(deps, msg);
  if (msg.step === "refund") return performRefund({ db: deps.db, stripeFor: deps.stripeFor, mail: deps.mail, appUrl: deps.appUrl, now: deps.now, tellPartner: deps.tellPartner }, msg.readingId);
  if (msg.step === "screen_1" || msg.step === "screen_2") return runScreen(deps, msg);
  const { db } = deps;
  const [r] = await db
    .select({ id: schema.paidReading.id, status: schema.paidReading.status, step: schema.paidReading.step, tries: schema.paidReading.tries, revised: schema.paidReading.revised, spread: schema.paidReading.spread, question: schema.paidReading.question, services: schema.paidReading.services, draft: schema.paidReading.draft, checks: schema.paidReading.checks, drawSessionId: schema.paidReading.drawSessionId, readyDay: schema.paidReading.localDay, service: schema.paidReading.service, scope: schema.paidReading.ziweiScope, sealed: schema.paidReading.ziweiSealed, email: schema.user.email, locale: schema.user.locale, lang: schema.paidReading.locale, partner: schema.paidReading.partnerSubject, season: sql<string | null>`(select season from draw_session where id = ${schema.paidReading.drawSessionId})` })
    .from(schema.paidReading)
    // A partner's order has no person here (no email): its partner is told instead.
    .leftJoin(schema.user, eq(schema.user.id, schema.paidReading.userId))
    .where(eq(schema.paidReading.id, msg.readingId));
  if (!r || r.status !== "writing" || r.step !== msg.step || r.tries !== msg.tries) return;
  const ziwei = r.service === "ziwei";
  if (!ziwei && !r.drawSessionId) return;
  const now = deps.now();
  const refund = (reason: RefundReason) => requestRefund(db, deps.send, r.id, reason, now).then(() => undefined);

  // The services are fixed when writing starts: one per role, three different companies.
  let services = r.services as Services | null;
  if (!services) {
    const picked = await choose(db, now);
    if (!picked) return refund("no_service");
    services = picked;
    await db.update(schema.paidReading).set({ services }).where(eq(schema.paidReading.id, r.id));
  }
  const role = ROLE_OF[msg.step];
  const lang = r.lang === "zh" ? "zh" : "en";
  const draft = r.draft as Draft | null;
  const checks = (r.checks as Checks | null) ?? {};
  const issues = [...(checks.check_1?.issues ?? []), ...(checks.check_2?.issues ?? [])];
  let prompt: { system: string; user: string };
  if (ziwei) {
    // A Zi Wei reading is written from the chart sealed when it was bought (spec §9): never from birth details.
    const snap = deps.ziweiKey && r.sealed ? await openSnapshot(deps.ziweiKey, r.id, r.sealed).catch(() => null) : null;
    if (!snap || !r.scope) return refund("no_service");
    prompt = ziweiPrompt(msg.step as "write" | "revise" | "check_1" | "check_2", snap, r.scope, r.question, lang, draft, issues);
  } else {
  const drawId = r.drawSessionId!;
  const [cards, guidance] = await Promise.all([drawnCards(db, drawId, r.spread ?? "one", lang), drawnGuidance(db, r.id, drawId, lang)]);
  const ownDeck = (msg.step === "write" || msg.step === "revise") && (await isOwnDeck(db, drawId));
  prompt =
    msg.step === "write"
      ? writerPrompt(r.question, cards, ownDeck, lang, guidance)
      : msg.step === "revise"
        ? revisePrompt(r.question, cards, draft!, issues, ownDeck, lang, guidance)
        : msg.step === "check_1"
          ? checker1Prompt(cards, draft!, undefined, lang, guidance)
          : checker2Prompt(cards, draft!, undefined, lang, guidance);
  }

  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, prompt) : ({ ok: false, failure: "other", error: "missing service" } as const);

  // A failed call or an unusable reply counts as a try, and is recorded on the reading for Orders and refunds. The
  // next try uses a fallback from a company this reading doesn't use yet, or the same service again when the failure
  // may pass; out of tries or options, the reading is refunded.
  const parsed = out.ok ? (role === "writer" ? parseDraft(out.text, r.scope === "chart" || r.scope === "pair" ? "chart" : (r.spread ?? "three")) : parseCheck(out.text)) : null;
  if (!parsed) {
    const f = failedTry(out);
    if (svc) await coolDown(db, svc.id, f, now);
    const entry = { at: now.toISOString(), step: msg.step, company: services[role].company, ...f };
    await db.update(schema.paidReading).set({ failures: sql`coalesce(${schema.paidReading.failures}, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb` }).where(eq(schema.paidReading.id, r.id));
    const tries = msg.tries + 1;
    if (tries >= MAX_TRIES) return refund("no_service");
    const next = await nextTry(db, services, role, now, f);
    if (!next) return refund("no_service");
    if (await advance(db, r.id, msg, { tries, services: next.services }, now)) await deps.send({ readingId: r.id, step: msg.step, tries }, next.delaySeconds ? { delaySeconds: next.delaySeconds } : undefined);
    return;
  }

  if (role === "writer") {
    if ("declined" in parsed) return refund("unsafe_question");
    const changes = { draft: parsed, step: "check_1" as const, tries: 0, ...(msg.step === "revise" ? { revised: true } : {}) };
    if (await advance(db, r.id, msg, changes, now)) await deps.send({ readingId: r.id, step: "check_1", tries: 0 });
    return;
  }

  const check = parsed as { pass: boolean; issues: string[] };
  const nextChecks = { ...checks, [msg.step]: check };
  if (!check.pass) {
    if (r.revised) return void (await advance(db, r.id, msg, { checks: nextChecks }, now), await refund("checks_failed"));
    if (await advance(db, r.id, msg, { checks: nextChecks, step: "revise", tries: 0 }, now)) await deps.send({ readingId: r.id, step: "revise", tries: 0 });
    return;
  }
  if (msg.step === "check_1") {
    if (await advance(db, r.id, msg, { checks: nextChecks, step: "check_2", tries: 0 }, now)) await deps.send({ readingId: r.id, step: "check_2", tries: 0 });
    return;
  }
  if (await advance(db, r.id, msg, { checks: nextChecks, status: "ready", step: null, readyAt: now }, now)) {
    // A partner's order: paid in Stars already, so nothing to charge; the partner fetches it and tells the person.
    if (r.partner) return void (await tellPartner(db, deps.tellPartner, r.id, now));
    // Delivered: now the held card is charged (the sweep tries again if Stripe doesn't answer).
    await captureReading(deps, r.id, now);
    if (r.email) await deps.mail(readingReadyEmail(r.email, r.season ? "season" : emailSpread(r.service, r.spread), new Date(`${r.readyDay}T12:00:00Z`), `${deps.appUrl}${ziwei ? "/chart/reading/" : "/ask/"}${r.id}`, await emailWording(db, r.locale))).catch(() => console.error("astro-api: reading-ready email not sent", r.id));
  }
}

/** How long a reply waits for an AI service before it goes back to the reader (spec §12). */
const SCREEN_WAIT_MS = 30 * 60_000;
/** While no AI service can screen, the step is tried again this often. */
const SCREEN_RETRY_S = 300;

/**
 * Screening a real reader's reply: checker 1, then checker 2, from two companies. They flag; they never rewrite. A
 * flag sends the reply back to the reader with the checkers' notes. With no usable service the step waits and
 * retries; after 30 minutes the reply goes back to the reader, who may then send it unchecked unless locked.
 */
async function runScreen(deps: PipelineDeps, msg: StepMessage): Promise<void> {
  const { db } = deps;
  const pr = schema.paidReading;
  const [r] = await db
    .select({
      id: pr.id,
      status: pr.status,
      step: pr.step,
      tries: pr.tries,
      spread: pr.spread,
      question: pr.question,
      service: pr.service,
      scope: pr.ziweiScope,
      sealed: pr.ziweiSealed,
      lang: pr.locale,
      services: pr.services,
      delivered: pr.reply,
      draft: pr.replyDraft,
      followUpQuestion: pr.followUpQuestion,
      followUpDraft: pr.followUpDraft,
      drawSessionId: pr.drawSessionId,
      readerEmail: schema.user.email,
      readerLocale: schema.user.locale
    })
    .from(pr)
    .innerJoin(schema.user, eq(schema.user.id, pr.readerId))
    .where(eq(pr.id, msg.readingId));
  const ziwei = r?.service === "ziwei";
  if (!r || r.status !== "checking" || r.step !== msg.step || r.tries !== msg.tries || (!ziwei && !r.drawSessionId)) return;
  // A delivered reading with a follow-up being checked: screen the answer; otherwise the reply itself.
  const followUp = r.delivered && r.followUpQuestion ? { question: r.followUpQuestion, answer: r.followUpDraft ?? "" } : null;
  const reply = (followUp ? r.delivered : r.draft) as Draft | null;
  if (!reply || (followUp && !followUp.answer)) return;
  const now = deps.now();
  const since = msg.since ?? now.getTime();
  const at = and(eq(pr.id, r.id), eq(pr.status, "checking"), eq(pr.step, msg.step as never), eq(pr.tries, msg.tries));
  const save = async (changes: Partial<typeof pr.$inferInsert>) => (await db.update(pr).set({ ...changes, progressAt: now }).where(at).returning({ id: pr.id })).length > 0;
  const backToReader = (checkNotes: unknown) => save({ status: followUp ? "follow_up" : "claimed", step: null, tries: 0, checkNotes });
  const unavailable = async () => {
    if (now.getTime() - since >= SCREEN_WAIT_MS) return void (await backToReader({ kind: "no_service" }));
    if (await save({ tries: msg.tries + 1 })) await deps.send({ readingId: r.id, step: msg.step, tries: msg.tries + 1, since }, { delaySeconds: SCREEN_RETRY_S });
  };

  let services = r.services as Services | null;
  if (!services) {
    services = await choose(db, now);
    if (!services) return unavailable();
    await db.update(pr).set({ services }).where(at);
  }
  const role = ROLE_OF[msg.step];
  let prompt: { system: string; user: string };
  if (ziwei) {
    // A Zi Wei reply is screened against its chart (never the birth details); without the key it waits, then goes back.
    const snap = deps.ziweiKey && r.sealed && r.scope ? await openSnapshot(deps.ziweiKey, r.id, r.sealed).catch(() => null) : null;
    if (!snap || !r.scope) return unavailable();
    prompt = ziweiScreenPrompt(snap, r.scope, r.question, reply, followUp ?? undefined, r.lang === "zh" ? "zh" : "en");
  } else {
    const [cards, guidance] = await Promise.all([drawnCards(db, r.drawSessionId!, r.spread ?? "one"), drawnGuidance(db, r.id, r.drawSessionId!)]);
    prompt = screenPrompt(r.question, cards, reply, followUp ?? undefined, guidance);
  }
  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, prompt) : ({ ok: false, failure: "other", error: "missing service" } as const);
  const check = out.ok ? parseCheck(out.text) : null;
  if (!check) {
    if (svc) await coolDown(db, svc.id, failedTry(out), now);
    // Up to three quick tries on the next company's service; after that, only the slow retry.
    const swapped = msg.tries + 1 < MAX_TRIES ? await fallback(db, services, role, now) : null;
    if (!swapped) return unavailable();
    if (await save({ tries: msg.tries + 1, services: swapped })) await deps.send({ readingId: r.id, step: msg.step, tries: msg.tries + 1, since });
    return;
  }
  if (!check.pass) {
    if (await backToReader({ kind: "flagged", issues: check.issues })) {
      await deps.mail(readerFlaggedEmail(r.readerEmail, `${deps.appUrl}/desk`, await emailWording(db, r.readerLocale))).catch(() => console.error("astro-api: flagged email not sent", r.id));
    }
    return;
  }
  if (msg.step === "screen_1") {
    if (await save({ step: "screen_2", tries: 0 })) await deps.send({ readingId: r.id, step: "screen_2", tries: 0, since });
    return;
  }
  const notify = { mail: deps.mail, appUrl: deps.appUrl };
  await (followUp ? deliverAnswer({ db, notify }, r.id, now, { screenTries: msg.tries }) : deliver({ db, notify }, r.id, now, { screenTries: msg.tries }));
}

/** Saves a step's result, only if the reading is still at this message's step and try. */
async function advance(db: AnyDb, id: string, msg: StepMessage, changes: Partial<typeof schema.paidReading.$inferInsert>, now: Date): Promise<boolean> {
  const moved = await db
    .update(schema.paidReading)
    .set({ ...changes, progressAt: now })
    .where(and(eq(schema.paidReading.id, id), eq(schema.paidReading.status, "writing"), eq(schema.paidReading.step, msg.step as never), eq(schema.paidReading.tries, msg.tries)))
    .returning({ id: schema.paidReading.id });
  return moved.length > 0;
}
