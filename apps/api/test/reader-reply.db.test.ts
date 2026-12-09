import { majors, minors } from "@astro/cards";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { readerRecordOwnDeck } from "@astro/app-core/paid/reader/draw";
import { saveDraft, sendReply } from "@astro/app-core/paid/reader/reply";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, env, http, person } from "./helpers";
import { FAIL, fakeAi, fakeStripe, MASTER, PASS, readerWithProfile, seedPaidSetup, seedReaderSetup, type Script } from "./paid-fixtures";

const H = 3_600_000;
const T0 = new Date("2026-11-30T02:00:00Z").getTime();
let now = T0;
const QUESTION = "Should I take the new role?";
const REPLY = { paragraphs: ["The Star asks you to trust the pull you feel.", "The Two of Cups says the people there matter.", "The Chariot reversed: go at your own pace."], closing: "What would a good first month look like?" };
const sent: StepMessage[] = [];
const mails: { to: string; subject: string; text: string }[] = [];
const notify = { mail: async (m: { to: string; subject: string; text: string }) => void mails.push(m), appUrl: env.APP_URL };
const deps = () => ({ db: http, send: async (m: StepMessage) => void sent.push(m), notify });

async function reader({ locked = false } = {}) {
  const r = await readerWithProfile(person);
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  await admin`update reader_profile set check_locked = ${locked} where user_id = ${r.uid}`;
  return r;
}
/** A three-pairs request the reader holds with its cards drawn: ready for a reply. */
async function claimed(readerId: string, holdHours = 24) {
  const p = await person();
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, reader_id, deadline_at, hold_until)
    values (${p.uid}, 'reader', 'three', ${QUESTION}, 'sgd', 3500, 'reader_picking', 'live', 'Asia/Singapore', '2026-11-30', 'reader', ${readerId}, ${new Date(T0 + 48 * H)}, ${new Date(T0 + holdHours * H)}) returning id`;
  const ids = [majors[17]!.id, minors[37]!.id, majors[1]!.id, minors[2]!.id, majors[7]!.id, minors[20]!.id];
  await readerRecordOwnDeck(http, readerId, r!.id, { positions: ids.map((card, i) => ({ card, reversed: i === 4 })) }, new Date(T0));
  return { id: r!.id, person: p };
}
const row = async (id: string) =>
  (await admin<{ status: string; step: string | null; reply: unknown; reply_draft: unknown; reply_checked: boolean | null; check_notes: { kind: string; issues?: string[] } | null; delivered_at: Date | null; follow_up_until: Date | null }[]>`
    select status, step, reply, reply_draft, reply_checked, check_notes, delivered_at, follow_up_until from paid_reading where id = ${id}`)[0]!;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string; box?: string }) => [e.status, e.code, e.box].filter(Boolean).join(" "));

/** Runs queued screening steps until none are left (at most 20). */
async function drain(script: Script) {
  const ai = fakeAi(script);
  const d: PipelineDeps = {
    db: http,
    fetch: ai.fetch,
    now: () => new Date(now),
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

describe("reader replies", () => {
  it("refuses a reply with an email address, phone number or link, naming the box", async () => {
    const luna = await reader();
    const r = await claimed(luna.uid);
    const withIn = (i: number, text: string) => ({ ...REPLY, paragraphs: REPLY.paragraphs.map((p, j) => (j === i ? `${p} ${text}` : p)) });
    expect(await code(sendReply(deps(), luna.uid, r.id, { reply: withIn(1, "Write to me at luna@mail.co"), check: false }, new Date(now)))).toBe("422 contact_details paragraph_2");
    expect(await code(sendReply(deps(), luna.uid, r.id, { reply: withIn(0, "Call 9123 4567"), check: false }, new Date(now)))).toBe("422 contact_details paragraph_1");
    expect(await code(sendReply(deps(), luna.uid, r.id, { reply: { ...REPLY, closing: "See www.luna.sg?" }, check: false }, new Date(now)))).toBe("422 contact_details closing");
    expect(await code(sendReply(deps(), luna.uid, r.id, { reply: { paragraphs: [], closing: "x" }, check: false }, new Date(now)))).toBe("422 bad_reply");
    expect((await row(r.id)).status).toBe("claimed");
  });

  it("saves a draft only for the reader holding the request", async () => {
    const luna = await reader();
    const nova = await reader();
    const r = await claimed(luna.uid);
    await saveDraft(http, luna.uid, r.id, REPLY, new Date(now));
    expect((await row(r.id)).reply_draft).toEqual(REPLY);
    expect(await code(saveDraft(http, nova.uid, r.id, REPLY, new Date(now)))).toBe("404 not_found");
    expect(await code(saveDraft(http, luna.uid, r.id, { paragraphs: ["x".repeat(1_201)], closing: "y" }, new Date(now)))).toBe("422 bad_reply");
    // A draft can be half written: empty boxes are kept, only the limits apply.
    await saveDraft(http, luna.uid, r.id, { paragraphs: ["Started.", "", ""], closing: "" }, new Date(now));
    expect((await row(r.id)).reply_draft).toEqual({ paragraphs: ["Started.", "", ""], closing: "" });
    expect(await code(saveDraft(http, luna.uid, r.id, { paragraphs: Array(8).fill("x"), closing: "" }, new Date(now)))).toBe("422 bad_reply");
  });

  it("delivers at once without a check, and through two checkers with one", async () => {
    const luna = await reader();
    const plain = await claimed(luna.uid);
    expect(await sendReply(deps(), luna.uid, plain.id, { reply: REPLY, check: false }, new Date(now))).toBe("ready");
    const p = await row(plain.id);
    expect(p).toMatchObject({ status: "ready", reply: REPLY, reply_draft: null, reply_checked: false });
    expect(p.delivered_at!.getTime()).toBe(now);
    expect(p.follow_up_until!.getTime()).toBe(now + 7 * 24 * H);
    expect(sent).toEqual([]);
    const toPerson = mails.find((m) => m.to === `${plain.person.uid}@example.com`)!;
    expect(toPerson.subject).toBe("Your reading is ready");
    expect(toPerson.text).not.toContain(QUESTION);
    expect(toPerson.text).not.toContain("AI");

    const checked = await claimed(luna.uid);
    expect(await sendReply(deps(), luna.uid, checked.id, { reply: REPLY, check: true }, new Date(now))).toBe("checking");
    expect((await row(checked.id)).status).toBe("checking");
    expect(sent.map((m) => m.step)).toEqual(["screen_1"]);
    const ai = await drain({ writer: [], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    expect(ai.bodies.map((b) => b.path).some((x) => x.includes("/anthropic/"))).toBe(false);
    expect(ai.bodies.every((b) => b.body.includes("never rewrite") && b.body.includes(REPLY.closing))).toBe(true);
    expect(ai.bodies.every((b) => !b.body.includes(checked.person.uid))).toBe(true);
    expect(await row(checked.id)).toMatchObject({ status: "ready", reply: REPLY, reply_checked: true, step: null });
  });

  it("sends a flagged reply back to the reader with the checkers' notes, then delivers after a clean resend", async () => {
    const luna = await reader();
    const r = await claimed(luna.uid);
    await sendReply(deps(), luna.uid, r.id, { reply: REPLY, check: true }, new Date(now));
    await drain({ writer: [], checker_1: [{ text: FAIL }], checker_2: [] });
    const flagged = await row(r.id);
    expect(flagged).toMatchObject({ status: "claimed", step: null, reply: null, reply_draft: REPLY, check_notes: { kind: "flagged", issues: ["Names the Tower, which wasn't drawn."] } });
    expect(mails.find((m) => m.to === `${luna.uid}@example.com`)!.subject).toBe("Your reply needs another look");
    expect(mails.some((m) => m.to === `${r.person.uid}@example.com`)).toBe(false);
    await sendReply(deps(), luna.uid, r.id, { reply: { ...REPLY, closing: "What first step feels right?" }, check: true }, new Date(now));
    await drain({ writer: [], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    expect(await row(r.id)).toMatchObject({ status: "ready", check_notes: null, reply: { ...REPLY, closing: "What first step feels right?" } });
  });

  it("forces the AI check for a locked reader even if they untick it", async () => {
    const luna = await reader({ locked: true });
    const r = await claimed(luna.uid);
    expect(await sendReply(deps(), luna.uid, r.id, { reply: REPLY, check: false }, new Date(now))).toBe("checking");
    expect(sent.map((m) => m.step)).toEqual(["screen_1"]);
  });

  it("refuses a send after the hold has ended and the request moved on", async () => {
    const luna = await reader();
    const nova = await reader();
    const late = await claimed(luna.uid, 1);
    now = T0 + 2 * H;
    expect(await code(sendReply(deps(), luna.uid, late.id, { reply: REPLY, check: false }, new Date(now)))).toBe("409 not_held");
    const moved = await claimed(luna.uid);
    await admin`update paid_reading set reader_id = ${nova.uid} where id = ${moved.id}`;
    expect(await code(sendReply(deps(), luna.uid, moved.id, { reply: REPLY, check: false }, new Date(now)))).toBe("404 not_found");
    expect((await row(moved.id)).reply).toBeNull();
  });

  it("lets the reader send unchecked after 30 minutes with no AI service, unless locked", async () => {
    const luna = await reader();
    const r = await claimed(luna.uid);
    await admin`update ai_service set enabled = false`;
    await sendReply(deps(), luna.uid, r.id, { reply: REPLY, check: true }, new Date(now));
    await drain({ writer: [], checker_1: [], checker_2: [] });
    expect((await row(r.id)).status).toBe("checking");
    expect(sent).toHaveLength(1);
    now = T0 + 31 * 60_000;
    await drain({ writer: [], checker_1: [], checker_2: [] });
    expect(await row(r.id)).toMatchObject({ status: "claimed", step: null, check_notes: { kind: "no_service" }, reply_draft: REPLY });
    expect(await sendReply(deps(), luna.uid, r.id, { reply: REPLY, check: false }, new Date(now))).toBe("ready");

    const locked = await reader({ locked: true });
    const l = await claimed(locked.uid);
    await sendReply(deps(), locked.uid, l.id, { reply: REPLY, check: true }, new Date(now));
    now += 31 * 60_000;
    await drain({ writer: [], checker_1: [], checker_2: [] });
    expect((await row(l.id)).check_notes).toEqual({ kind: "no_service" });
    expect(await sendReply(deps(), locked.uid, l.id, { reply: REPLY, check: false }, new Date(now))).toBe("checking");
  });
});
