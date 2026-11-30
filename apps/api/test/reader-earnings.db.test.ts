import { majors, minors } from "@astro/cards";
import { markRefunded } from "@astro/app-core/paid/checkout";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { readerRecordOwnDeck } from "@astro/app-core/paid/reader/draw";
import { deskEarnings, recordEarning } from "@astro/app-core/paid/reader/earnings";
import { answerFollowUp, askFollowUp, sendReply } from "@astro/app-core/paid/reader/reply";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, env, http, person } from "./helpers";
import { FAIL, fakeAi, fakeStripe, MASTER, PASS, readerWithProfile, seedPaidSetup, seedReaderSetup, type Script } from "./paid-fixtures";

const H = 3_600_000;
const D = 24 * H;
const T0 = new Date("2026-11-30T02:00:00Z").getTime(); // 10:00 on 30 Nov in Singapore
let now = T0;
const REPLY = { paragraphs: ["The Star asks you to trust the pull you feel.", "The Two of Cups says the people there matter.", "The Chariot reversed: go at your own pace."], closing: "What would a good first month look like?" };
const sent: StepMessage[] = [];
const mails: { to: string; subject: string; text: string }[] = [];
const notify = { mail: async (m: { to: string; subject: string; text: string }) => void mails.push(m), appUrl: env.APP_URL };
const deps = () => ({ db: http, send: async (m: StepMessage) => void sent.push(m), notify });
const at = () => new Date(now);

async function reader({ locked = false, owner = false } = {}) {
  const r = await readerWithProfile(person);
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  await admin`update reader_profile set check_locked = ${locked} where user_id = ${r.uid}`;
  if (owner) await admin`insert into staff_role (user_id, role) values (${r.uid}, 'owner')`;
  return r;
}
/** A request held by the reader with cards drawn (claimed). */
async function claimed(readerId: string, { amount = 700, mode = "live" } = {}) {
  const p = await person();
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, reader_id, deadline_at, hold_until, payment_intent)
    values (${p.uid}, 'reader', 'three', 'Where next?', 'sgd', ${amount}, 'reader_picking', ${mode}, 'Asia/Singapore', '2026-11-30', 'reader', ${readerId}, ${new Date(now + 48 * H)}, ${new Date(now + 24 * H)}, ${`pi_${Math.random().toString(36).slice(2)}`}) returning id`;
  const ids = [majors[17]!.id, minors[37]!.id, majors[1]!.id, minors[2]!.id, majors[7]!.id, minors[20]!.id];
  await readerRecordOwnDeck(http, readerId, r!.id, { positions: ids.map((card) => ({ card, reversed: false })) }, at());
  return { id: r!.id, person: p };
}
async function delivered(readerId: string, opts: { amount?: number; mode?: string } = {}) {
  const r = await claimed(readerId, opts);
  await sendReply(deps(), readerId, r.id, { reply: REPLY, check: false }, at());
  return r;
}
const lines = async (readingId: string) => admin<{ kind: string; amount_minor: number; month: string; payout_id: string | null }[]>`select kind, amount_minor, month::text, payout_id from reader_earning where reading_id = ${readingId} order by created_at`;
const row = async (id: string) =>
  (await admin<{ status: string; follow_up_question: string | null; follow_up_answer: string | null; hold_until: Date | null; check_notes: unknown }[]>`select status, follow_up_question, follow_up_answer, hold_until, check_notes from paid_reading where id = ${id}`)[0]!;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string; box?: string }) => [e.status, e.code, e.box].filter(Boolean).join(" "));

async function drain(script: Script) {
  const ai = fakeAi(script);
  const d: PipelineDeps = {
    db: http,
    fetch: ai.fetch,
    now: at,
    masterKey: MASTER,
    gatewayUrl: "http://127.0.0.1:8799/gateway",
    send: async (m) => void sent.push(m),
    sendMany: async (ms) => void sent.push(...ms),
    mail: async (m) => void mails.push(m),
    appUrl: env.APP_URL,
    stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: fakeStripe().fetch })
  };
  for (let i = 0; i < 20 && sent.length; i++) await runStep(d, sent.shift()!);
  return ai;
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  now = T0;
  sent.length = 0;
  mails.length = 0;
  await seedPaidSetup();
  await seedReaderSetup();
});
afterAll(closeAll);

describe("reader earnings", () => {
  it("records 60% of the amount paid, rounded down, once, when delivered", async () => {
    const luna = await reader();
    const a = await delivered(luna.uid, { amount: 700 });
    expect(await lines(a.id)).toEqual([{ kind: "earned", amount_minor: 420, month: "2026-11-01", payout_id: null }]);
    await recordEarning(http, a.id, at());
    expect(await lines(a.id)).toHaveLength(1);
    now = new Date("2026-11-30T17:00:00Z").getTime(); // 01:00 on 1 Dec in Singapore
    const b = await delivered(luna.uid, { amount: 333 });
    expect(await lines(b.id)).toEqual([{ kind: "earned", amount_minor: 199, month: "2026-12-01", payout_id: null }]);
  });

  it("records nothing in test mode or for the owner's own readings", async () => {
    const luna = await reader();
    const test = await delivered(luna.uid, { mode: "test" });
    expect(await lines(test.id)).toEqual([]);
    const owner = await reader({ owner: true });
    const own = await delivered(owner.uid);
    expect(await lines(own.id)).toEqual([]);
  });

  it("reverses an earning on refund, in the next month after a payout", async () => {
    const luna = await reader();
    const paidOut = await delivered(luna.uid);
    const [p] = await admin<{ id: string }[]>`insert into reader_payout (reader_id, currency, month, total_minor, paid_by) values (${luna.uid}, 'sgd', '2026-11-01', 420, ${luna.uid}) returning id`;
    await admin`update reader_earning set payout_id = ${p!.id} where reading_id = ${paidOut.id}`;
    const unpaid = await delivered(luna.uid);
    now = T0 + 5 * D; // 5 Dec
    const pi = async (id: string) => (await admin<{ payment_intent: string }[]>`select payment_intent from paid_reading where id = ${id}`)[0]!.payment_intent;
    await markRefunded(http, await pi(paidOut.id), "re_1", at());
    await markRefunded(http, await pi(unpaid.id), "re_2", at());
    await markRefunded(http, await pi(paidOut.id), "re_1", at()); // Stripe's retry
    expect(await lines(paidOut.id)).toEqual([
      { kind: "earned", amount_minor: 420, month: "2026-11-01", payout_id: p!.id },
      { kind: "reversed", amount_minor: -420, month: "2026-12-01", payout_id: null }
    ]);
    expect((await lines(unpaid.id)).map((l) => [l.kind, l.amount_minor, l.month])).toEqual([["earned", 420, "2026-11-01"], ["reversed", -420, "2026-11-01"]]);
    const [sum] = await admin<{ total: number }[]>`select sum(amount_minor)::int as total from reader_earning where reader_id = ${luna.uid}`;
    expect(sum!.total).toBe(0);
    const desk = await deskEarnings(http, luna.uid);
    expect(desk.lines.map((l) => l.amount)).toEqual(expect.arrayContaining([420, -420, 420, -420]));
    expect(desk.payouts).toEqual([expect.objectContaining({ month: "2026-11-01", currency: "sgd", total: 420 })]);
    expect(JSON.stringify(desk)).not.toContain("Where next?");
  });
});

describe("the follow-up", () => {
  it("allows one follow-up within 7 days, screened, and refuses a second or a late one", async () => {
    const luna = await reader();
    const r = await delivered(luna.uid);
    const stranger = await person();
    now = T0 + D;
    expect(await code(askFollowUp(http, notify, stranger.uid, r.id, "And after that?", at()))).toBe("404 not_found");
    expect(await code(askFollowUp(http, notify, r.person.uid, r.id, "I want to end my life", at()))).toBe("422 support");
    expect(await code(askFollowUp(http, notify, r.person.uid, r.id, "Text me on 9123 4567", at()))).toBe("422 contact_details");
    expect(await code(askFollowUp(http, notify, r.person.uid, r.id, "x".repeat(501), at()))).toBe("422 bad_question");
    mails.length = 0;
    await askFollowUp(http, notify, r.person.uid, r.id, "  What should I do first?  ", at());
    const f = await row(r.id);
    expect(f).toMatchObject({ status: "follow_up", follow_up_question: "What should I do first?" });
    expect(f.hold_until!.getTime()).toBe(now + 48 * H);
    expect(mails.map((m) => [m.to, m.subject])).toEqual([[`${luna.uid}@example.com`, "A follow-up question is waiting"]]);
    expect(mails[0]!.text).not.toContain("What should I do first?");
    expect(await code(askFollowUp(http, notify, r.person.uid, r.id, "One more?", at()))).toBe("409 closed");

    const late = await delivered(luna.uid);
    now += 8 * D;
    expect(await code(askFollowUp(http, notify, late.person.uid, late.id, "Still there?", at()))).toBe("409 closed");
  });

  it("answers the follow-up through the same checks as a reply", async () => {
    const luna = await reader();
    const plain = await delivered(luna.uid);
    await askFollowUp(http, notify, plain.person.uid, plain.id, "What first?", at());
    expect(await code(answerFollowUp(deps(), luna.uid, plain.id, "Email me: luna@x.co", false, at()))).toBe("422 contact_details answer");
    const nova = await reader();
    expect(await code(answerFollowUp(deps(), nova.uid, plain.id, "Start small.", false, at()))).toBe("404 not_found");
    mails.length = 0;
    expect(await answerFollowUp(deps(), luna.uid, plain.id, "Start small: one conversation this week.", false, at())).toBe("answered");
    expect(await row(plain.id)).toMatchObject({ status: "answered", follow_up_answer: "Start small: one conversation this week." });
    expect(mails.map((m) => [m.to, m.subject])).toEqual([[`${plain.person.uid}@example.com`, "Your follow-up has an answer"]]);

    const checked = await delivered(luna.uid);
    await askFollowUp(http, notify, checked.person.uid, checked.id, "What first?", at());
    expect(await answerFollowUp(deps(), luna.uid, checked.id, "Rest first.", true, at())).toBe("checking");
    await drain({ writer: [], checker_1: [{ text: FAIL }], checker_2: [] });
    expect(await row(checked.id)).toMatchObject({ status: "follow_up", follow_up_answer: null, check_notes: { kind: "flagged", issues: ["Names the Tower, which wasn't drawn."] } });
    await answerFollowUp(deps(), luna.uid, checked.id, "Rest first, then decide.", true, at());
    const ai = await drain({ writer: [], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    expect(ai.bodies.every((b) => b.body.includes("What first?") && b.body.includes("Rest first, then decide."))).toBe(true);
    expect(await row(checked.id)).toMatchObject({ status: "answered", follow_up_answer: "Rest first, then decide.", check_notes: null });
    expect(await lines(checked.id)).toHaveLength(1);
  });
});
