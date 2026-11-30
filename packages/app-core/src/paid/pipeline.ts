import { getCard } from "@astro/cards";
import { and, eq, schema, type AnyDb } from "@astro/db";
import { applyOverrides, getMeaning, pairText } from "@astro/meanings";
import { decryptKey, generate, pickServices, readerFlaggedEmail, readingReadyEmail, type Failure, type Mail, type RoleService, type Slot } from "@astro/server";
import { liveSnapshot } from "../copy";
import { checker1Prompt, checker2Prompt, revisePrompt, screenPrompt, writerPrompt, type DrawnForPrompt } from "./prompts";
import { deliver, deliverAnswer } from "./reader/reply";
import { performRefund, requestRefund, type RefundReason } from "./refund";
import { parseCheck, parseDraft, type Draft } from "./replies";
import type { Send, SendMany, StepMessage, StripeFor } from "./types";

export type { StepMessage } from "./types";

export interface PipelineDeps {
  db: AnyDb;
  fetch: typeof fetch;
  now: () => Date;
  masterKey: string;
  gatewayUrl: string;
  send: Send;
  /** Several messages in one queue call; the sweep uses it so a run stays a handful of calls. */
  sendMany: SendMany;
  mail: (m: Mail) => Promise<void>;
  appUrl: string;
  stripeFor: StripeFor;
}

type Role = "writer" | "checker_1" | "checker_2";
type Services = Record<Role, { id: string; company: string }>;
type Checks = Partial<Record<"check_1" | "check_2", { pass: boolean; issues: string[] }>>;

const ROLE_OF: Record<Exclude<StepMessage["step"], "refund">, Role> = { write: "writer", revise: "writer", check_1: "checker_1", check_2: "checker_2", screen_1: "checker_1", screen_2: "checker_2" };
const MAX_TRIES = 3;
/** How long a failing service is skipped: a busy or slow one briefly, one out of credit or with a bad key for an hour. */
const COOLDOWN_MS: Record<Failure, number> = { timeout: 5 * 60_000, server: 5 * 60_000, quota: 60 * 60_000, auth: 60 * 60_000, other: 0 };

/**
 * One queue message: one step of one reading. Does nothing unless the reading is still at exactly this step and try
 * (a duplicate or late message changes nothing). Each step makes one AI call and saves its result before queuing
 * the next, so every run stays small.
 */
export async function runStep(deps: PipelineDeps, msg: StepMessage): Promise<void> {
  if (msg.step === "refund") return performRefund({ db: deps.db, stripeFor: deps.stripeFor, mail: deps.mail, appUrl: deps.appUrl, now: deps.now }, msg.readingId);
  if (msg.step === "screen_1" || msg.step === "screen_2") return runScreen(deps, msg);
  const { db } = deps;
  const [r] = await db
    .select({ id: schema.paidReading.id, status: schema.paidReading.status, step: schema.paidReading.step, tries: schema.paidReading.tries, revised: schema.paidReading.revised, spread: schema.paidReading.spread, question: schema.paidReading.question, services: schema.paidReading.services, draft: schema.paidReading.draft, checks: schema.paidReading.checks, drawSessionId: schema.paidReading.drawSessionId, readyDay: schema.paidReading.localDay, email: schema.user.email })
    .from(schema.paidReading)
    .innerJoin(schema.user, eq(schema.user.id, schema.paidReading.userId))
    .where(eq(schema.paidReading.id, msg.readingId));
  if (!r || r.status !== "writing" || r.step !== msg.step || r.tries !== msg.tries || !r.drawSessionId) return;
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
  const cards = await drawnCards(db, r.drawSessionId, r.spread);
  const draft = r.draft as Draft | null;
  const checks = (r.checks as Checks | null) ?? {};
  const prompt =
    msg.step === "write"
      ? writerPrompt(r.question, cards)
      : msg.step === "revise"
        ? revisePrompt(r.question, cards, draft!, [...(checks.check_1?.issues ?? []), ...(checks.check_2?.issues ?? [])])
        : msg.step === "check_1"
          ? checker1Prompt(cards, draft!)
          : checker2Prompt(cards, draft!);

  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, prompt) : ({ ok: false, failure: "other", error: "missing service" } as const);

  // A failed call or an unusable reply counts as a try. The next try uses the next usable fallback from a company
  // this reading doesn't use yet; out of tries or fallbacks, the reading is refunded.
  const parsed = out.ok ? (role === "writer" ? parseDraft(out.text, r.spread) : parseCheck(out.text)) : null;
  if (!parsed) {
    if (!out.ok && svc) await coolDown(db, svc.id, out.failure, now);
    const tries = msg.tries + 1;
    if (tries >= MAX_TRIES) return refund("no_service");
    const swapped = out.ok ? services : await fallback(db, services, role, now);
    if (!swapped) return refund("no_service");
    if (await advance(db, r.id, msg, { tries, services: swapped }, now)) await deps.send({ readingId: r.id, step: msg.step, tries });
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
    await deps.mail(readingReadyEmail(r.email, r.spread, new Date(`${r.readyDay}T12:00:00Z`), `${deps.appUrl}/ask/${r.id}`)).catch(() => console.error("astro-api: reading-ready email not sent", r.id));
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
      services: pr.services,
      delivered: pr.reply,
      draft: pr.replyDraft,
      followUpQuestion: pr.followUpQuestion,
      followUpDraft: pr.followUpDraft,
      drawSessionId: pr.drawSessionId,
      readerEmail: schema.user.email
    })
    .from(pr)
    .innerJoin(schema.user, eq(schema.user.id, pr.readerId))
    .where(eq(pr.id, msg.readingId));
  if (!r || r.status !== "checking" || r.step !== msg.step || r.tries !== msg.tries || !r.drawSessionId) return;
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
  const cards = await drawnCards(db, r.drawSessionId, r.spread);
  const svc = await serviceRow(db, services[role].id);
  const out = svc ? await call(deps, svc, screenPrompt(r.question, cards, reply, followUp ?? undefined)) : ({ ok: false, failure: "other", error: "missing service" } as const);
  const check = out.ok ? parseCheck(out.text) : null;
  if (!check) {
    if (!out.ok && svc) await coolDown(db, svc.id, out.failure, now);
    // Up to three quick tries on the next company's service; after that, only the slow retry.
    const swapped = msg.tries + 1 < MAX_TRIES ? await fallback(db, services, role, now) : null;
    if (!swapped) return unavailable();
    if (await save({ tries: msg.tries + 1, services: swapped })) await deps.send({ readingId: r.id, step: msg.step, tries: msg.tries + 1, since });
    return;
  }
  if (!check.pass) {
    if (await backToReader({ kind: "flagged", issues: check.issues })) {
      await deps.mail(readerFlaggedEmail(r.readerEmail, `${deps.appUrl}/desk`)).catch(() => console.error("astro-api: flagged email not sent", r.id));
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

async function roleSetup(db: AnyDb) {
  const [slots, services] = await Promise.all([
    db.select({ role: schema.aiRoleSlot.role, position: schema.aiRoleSlot.position, serviceId: schema.aiRoleSlot.serviceId }).from(schema.aiRoleSlot),
    db.select({ id: schema.aiService.id, name: schema.aiService.name, company: schema.aiService.company, enabled: schema.aiService.enabled, lastTestOk: schema.aiService.lastTestOk, cooldownUntil: schema.aiService.cooldownUntil }).from(schema.aiService)
  ]);
  return { slots: slots as Slot[], services: services as RoleService[] };
}

async function choose(db: AnyDb, now: Date): Promise<Services | null> {
  const { slots, services } = await roleSetup(db);
  const picked = pickServices(slots, services, now);
  if (!picked) return null;
  const company = (id: string) => services.find((s) => s.id === id)!.company;
  return { writer: { id: picked.writer, company: company(picked.writer) }, checker_1: { id: picked.checker_1, company: company(picked.checker_1) }, checker_2: { id: picked.checker_2, company: company(picked.checker_2) } };
}

/** The role's next usable service from a company the reading's other roles don't use. */
async function fallback(db: AnyDb, current: Services, role: Role, now: Date): Promise<Services | null> {
  const { slots, services } = await roleSetup(db);
  const taken = new Set((Object.keys(current) as Role[]).filter((k) => k !== role).map((k) => current[k].company.trim().toLowerCase()));
  const next = slots
    .filter((s) => s.role === role)
    .sort((a, b) => a.position - b.position)
    .map((s) => services.find((x) => x.id === s.serviceId))
    .find((s): s is RoleService => Boolean(s && s.enabled && s.id !== current[role].id && !(s.cooldownUntil && s.cooldownUntil > now) && !taken.has(s.company.trim().toLowerCase())));
  return next ? { ...current, [role]: { id: next.id, company: next.company } } : null;
}

async function coolDown(db: AnyDb, id: string, failure: Failure, now: Date): Promise<void> {
  const ms = COOLDOWN_MS[failure];
  await db
    .update(schema.aiService)
    .set({ lastError: `${failure} during a paid reading`, ...(ms ? { cooldownUntil: new Date(now.getTime() + ms) } : {}) })
    .where(eq(schema.aiService.id, id));
}

async function serviceRow(db: AnyDb, id: string) {
  const [s] = await db
    .select({ id: schema.aiService.id, provider: schema.aiService.provider, model: schema.aiService.model, baseUrl: schema.aiService.baseUrl, keyCiphertext: schema.aiService.keyCiphertext, keyIv: schema.aiService.keyIv, maxTokens: schema.aiService.maxTokens, temperature: schema.aiService.temperature, timeoutMs: schema.aiService.timeoutMs })
    .from(schema.aiService)
    .where(eq(schema.aiService.id, id));
  return s ?? null;
}

async function call(deps: PipelineDeps, s: NonNullable<Awaited<ReturnType<typeof serviceRow>>>, prompt: { system: string; user: string }) {
  if (!s.keyCiphertext || !s.keyIv) return { ok: false as const, failure: "auth" as const, error: "no key" };
  const key = await decryptKey(deps.masterKey, { ciphertext: s.keyCiphertext, iv: s.keyIv }, s.id);
  // Paid readings need room for three paragraphs and a closing question, whatever the connection test used.
  return generate({ provider: s.provider, model: s.model, baseUrl: s.baseUrl, timeoutMs: s.timeoutMs, maxTokens: Math.max(s.maxTokens, 1200), temperature: s.temperature }, key, deps.fetch, deps.gatewayUrl, prompt);
}

/** The cards picked for a reading, with Astro's published meaning for each (as the reading page shows them). */
async function drawnCards(db: AnyDb, sessionId: string, spread: "one" | "three"): Promise<DrawnForPrompt[]> {
  const [decks, overrides] = await Promise.all([
    db.select({ stage: schema.drawDeck.stage, order: schema.drawDeck.order, orientations: schema.drawDeck.orientations, picks: schema.drawDeck.picks }).from(schema.drawDeck).where(eq(schema.drawDeck.sessionId, sessionId)),
    // Always the newest published meanings (one small read per step): a publish applies to the next step at once.
    liveSnapshot(db, "meanings", false)
  ]);
  const picked = (stage: string) => {
    const d = decks.find((x) => x.stage === stage);
    return (d?.picks ?? []).map((p) => ({ cardId: d!.order[p]!, reversed: d!.orientations[p] === "reversed" }));
  };
  const meaningOf = (id: string) => applyOverrides(getMeaning(id), overrides);
  const orientation = (rev: boolean) => (rev ? "reversed" : "upright") as "upright" | "reversed";
  if (spread === "one") {
    return picked("single").map((c) => {
      const m = meaningOf(c.cardId);
      const side = c.reversed ? m.reversed : m.upright;
      return { position: "single", role: "card", cardId: c.cardId, name: getCard(c.cardId).name, orientation: orientation(c.reversed), meaning: [side.summary, ...side.body].join(" ") };
    });
  }
  const majors = picked("majors");
  const minors = picked("minors");
  const positions = ["past", "present", "future"] as const;
  return positions.flatMap((position, i) => {
    const mj = majors[i];
    const mn = minors[i];
    if (!mj || !mn) return [];
    const pair = pairText({ meaning: meaningOf(mj.cardId), name: getCard(mj.cardId).name, reversed: mj.reversed }, { meaning: meaningOf(mn.cardId), name: getCard(mn.cardId).name, reversed: mn.reversed }, position);
    return [
      { position, role: "major" as const, cardId: mj.cardId, name: getCard(mj.cardId).name, orientation: orientation(mj.reversed), meaning: pair.theme },
      { position, role: "clarifier" as const, cardId: mn.cardId, name: getCard(mn.cardId).name, orientation: orientation(mn.reversed), meaning: pair.clarifier }
    ];
  });
}


