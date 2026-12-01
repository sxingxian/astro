import { and, eq, schema, sql, type AnyDb } from "@astro/db";
import { getSetting } from "@astro/server";
import { drawnCards, isOwnDeck } from "./cards";
import type { PipelineDeps } from "./pipeline";
import { challengePrompt, challengeRevisePrompt, checker1Prompt, checker2Prompt } from "./prompts";
import { parseCheck, parseDraft, type Draft } from "./replies";
import { aiReady, call, choose, coolDown, fallback, MAX_TRIES, serviceRow, type Role, type Services } from "./services";
import type { Send, StepMessage } from "./types";

/**
 * "Challenge this reading" (Plan 5 Part 3): at most one per AI reading. It runs the reading's writer and two checkers
 * (one call per queue step), with the original reading as context. The portal makes it free, paid or off; a request
 * already made finishes whatever the portal changes later.
 */

export type ChallengeStatus = (typeof schema.CHALLENGE_STATUSES)[number];
type Row = typeof schema.readingChallenge.$inferSelect;
type Checks = Partial<Record<"check_1" | "check_2", { pass: boolean; issues: string[] }>>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A free challenge that couldn't be written may be asked once more, after this long. */
const RETRY_MS = 60 * 60_000;
const ROLE_OF: Record<"write" | "revise" | "check_1" | "check_2", Role> = { write: "writer", revise: "writer", check_1: "checker_1", check_2: "checker_2" };

/** What the reading page shows about challenges. `offer` is the button: free, paid, paused (no AI right now) or none. */
export interface ChallengeView {
  offer: "free" | "paid" | "paused" | null;
  status: ChallengeStatus | null;
  draft: Draft | null;
  price: number | null;
  /** A free challenge that failed once: when it may be asked again. */
  retryAt: string | null;
}

/** When a failed free challenge may be asked again, or null when it can't be (paid, already retried, not failed). */
function retryAt(c: Row | undefined): Date | null {
  return c && c.status === "failed" && c.amountMinor === null && c.attempts < 2 && c.failedAt ? new Date(c.failedAt.getTime() + RETRY_MS) : null;
}

const challengeRow = async (db: AnyDb, readingId: string) => (await db.select().from(schema.readingChallenge).where(eq(schema.readingChallenge.paidReadingId, readingId)))[0];

/** The challenge part of a reading's view: only for ready AI readings. */
export async function challengeView(db: AnyDb, reading: { id: string; kind: "ai" | "reader"; status: string }, now: Date): Promise<ChallengeView | null> {
  if (reading.kind !== "ai" || reading.status !== "ready") return null;
  const [c, mode] = await Promise.all([challengeRow(db, reading.id), getSetting(db, "challenge_mode")]);
  const retry = retryAt(c);
  const open = !c || c.status === "expired";
  const offer = mode === "off" || (!open && !retry) ? null : !(await aiReady(db, now)) ? "paused" : retry ? "free" : mode;
  return { offer, status: open ? null : c.status, draft: c?.status === "ready" ? (c.draft as Draft) : null, price: null, retryAt: retry?.toISOString() ?? null };
}

export type ChallengeRequest = { outcome: "writing" | "exists" | "off" | "missing" | "paused" } | { outcome: "wait"; retryAt: Date };

/** The person asks for a challenge to their ready AI reading. Free: queued at once. Two taps make one challenge. */
export async function requestChallenge(deps: { db: AnyDb; send: Send; now: Date }, userId: string, readingId: string): Promise<ChallengeRequest> {
  const { db, now } = deps;
  if (!UUID.test(readingId)) return { outcome: "missing" };
  const pr = schema.paidReading;
  const [r] = await db.select({ id: pr.id }).from(pr).where(and(eq(pr.id, readingId), eq(pr.userId, userId), eq(pr.kind, "ai"), eq(pr.status, "ready")));
  if (!r) return { outcome: "missing" };
  const [mode, c] = await Promise.all([getSetting(db, "challenge_mode"), challengeRow(db, readingId)]);
  if (mode === "off") return { outcome: "off" };
  const retry = retryAt(c);
  if (c && c.status !== "expired" && !retry) return { outcome: "exists" };
  if (retry && retry > now) return { outcome: "wait", retryAt: retry };
  if (!(await aiReady(db, now))) return { outcome: "paused" };

  const rc = schema.readingChallenge;
  const started = retry
    ? await db
        .update(rc)
        .set({ status: "writing", step: "write", tries: 0, revised: false, services: null, draft: null, checks: null, failedAt: null, attempts: 2, progressAt: now })
        .where(and(eq(rc.paidReadingId, readingId), eq(rc.status, "failed"), eq(rc.attempts, 1), sql`${rc.amountMinor} is null`))
        .returning({ id: rc.paidReadingId })
    : await db.insert(rc).values({ paidReadingId: readingId, status: "writing", step: "write", createdAt: now, progressAt: now }).onConflictDoNothing().returning({ id: rc.paidReadingId });
  if (!started.length) return { outcome: "exists" };
  await deps.send({ readingId, step: "write", tries: 0, challenge: true });
  return { outcome: "writing" };
}

/**
 * One step of a challenge. Like a reading's step: does nothing unless the challenge is still at exactly this step and
 * try; one AI call; saves before queuing the next. Can't be written (out of tries, checks fail after the revision, or
 * the question declined): a free challenge fails, a paid one goes to refunding.
 */
export async function runChallengeStep(deps: PipelineDeps, msg: StepMessage): Promise<void> {
  if (msg.step !== "write" && msg.step !== "revise" && msg.step !== "check_1" && msg.step !== "check_2") return;
  const step = msg.step;
  const { db } = deps;
  const rc = schema.readingChallenge;
  const pr = schema.paidReading;
  const [r] = await db
    .select({ status: rc.status, step: rc.step, tries: rc.tries, revised: rc.revised, services: rc.services, draft: rc.draft, checks: rc.checks, amountMinor: rc.amountMinor, question: pr.question, spread: pr.spread, drawSessionId: pr.drawSessionId, original: pr.draft })
    .from(rc)
    .innerJoin(pr, eq(pr.id, rc.paidReadingId))
    .where(eq(rc.paidReadingId, msg.readingId));
  if (!r || r.status !== "writing" || r.step !== step || r.tries !== msg.tries || !r.drawSessionId || !r.original) return;
  const now = deps.now();
  const id = msg.readingId;
  const at = and(eq(rc.paidReadingId, id), eq(rc.status, "writing"), eq(rc.step, step), eq(rc.tries, msg.tries));
  const save = async (changes: Partial<typeof rc.$inferInsert>) => (await db.update(rc).set({ ...changes, progressAt: now }).where(at).returning({ id: rc.paidReadingId })).length > 0;
  const next = (s: typeof step, tries: number) => deps.send({ readingId: id, step: s, tries, challenge: true });
  const fail = async (changes: Partial<typeof rc.$inferInsert> = {}) => void (await save({ ...changes, status: r.amountMinor === null ? "failed" : "refunding", step: null, failedAt: now }));

  let services = r.services as Services | null;
  if (!services) {
    services = await choose(db, now);
    if (!services) return fail();
    await db.update(rc).set({ services }).where(at);
  }
  const role = ROLE_OF[step];
  const cards = await drawnCards(db, r.drawSessionId, r.spread);
  const original = r.original as Draft;
  const draft = r.draft as Draft | null;
  const checks = (r.checks as Checks | null) ?? {};
  const ownDeck = role === "writer" && (await isOwnDeck(db, r.drawSessionId));
  const prompt =
    step === "write"
      ? challengePrompt(r.question, cards, original, ownDeck)
      : step === "revise"
        ? challengeRevisePrompt(r.question, cards, original, draft!, [...(checks.check_1?.issues ?? []), ...(checks.check_2?.issues ?? [])], ownDeck)
        : step === "check_1"
          ? checker1Prompt(cards, draft!, original)
          : checker2Prompt(cards, draft!, original);

  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, prompt) : ({ ok: false, failure: "other", error: "missing service" } as const);
  const parsed = out.ok ? (role === "writer" ? parseDraft(out.text, r.spread) : parseCheck(out.text)) : null;
  if (!parsed) {
    if (!out.ok && svc) await coolDown(db, svc.id, out.failure, now);
    const tries = msg.tries + 1;
    if (tries >= MAX_TRIES) return fail();
    const swapped = out.ok ? services : await fallback(db, services, role, now);
    if (!swapped) return fail();
    if (await save({ tries, services: swapped })) await next(step, tries);
    return;
  }

  if (role === "writer") {
    if ("declined" in parsed) return fail();
    if (await save({ draft: parsed, step: "check_1", tries: 0, ...(step === "revise" ? { revised: true } : {}) })) await next("check_1", 0);
    return;
  }
  const check = parsed as { pass: boolean; issues: string[] };
  const nextChecks = { ...checks, [step]: check };
  if (!check.pass) {
    if (r.revised) return fail({ checks: nextChecks });
    if (await save({ checks: nextChecks, step: "revise", tries: 0 })) await next("revise", 0);
    return;
  }
  if (step === "check_1") {
    if (await save({ checks: nextChecks, step: "check_2", tries: 0 })) await next("check_2", 0);
    return;
  }
  await save({ checks: nextChecks, status: "ready", step: null });
}
