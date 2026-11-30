import type { PipelineDeps } from "@astro/app-core/paid/pipeline";
import { sweep } from "@astro/app-core/paid/sweep";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, MASTER, paidEnv, readerWithProfile, seedPaidSetup, seedReaderSetup, steps, stripeSignature } from "./paid-fixtures";

const H = 3_600_000;
const T0 = new Date("2026-11-30T02:00:00Z").getTime();
let now = T0;
let queue = fakeQueue();
const mails: { to: string; subject: string; text: string }[] = [];
let ownerEmail = "";
const deps = (): PipelineDeps => ({
  db: http,
  fetch,
  now: () => new Date(now),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send: async (m) => void queue.sent.push(m),
  sendMany: async (ms) => void queue.sent.push(...ms),
  mail: async (m) => void mails.push(m),
  appUrl: env.APP_URL,
  stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: fakeStripe().fetch })
});
const run = () => sweep(deps(), new Date(now));

async function reader(name = "Luna", taking = true) {
  const r = await readerWithProfile(person, { name, taking });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  return r;
}
type Fields = { status: string; readerId?: string | null; chosen?: string | null; offerUntil?: number | null; holdUntil?: number | null; deadlineAt?: number | null; misses?: number; deliveredAt?: number | null; question?: string | null; progressAt?: number; warned?: number | null; step?: string | null };
const ts = (v: number | null | undefined) => (v == null ? null : new Date(v));
async function reading(f: Fields) {
  const p = await person();
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id, chosen_reader_id,
      offer_until, hold_until, deadline_at, misses, delivered_at, follow_up_question, progress_at, hold_warned_at, step, payment_intent, paid_at, reply, reply_draft)
    values (${p.uid}, 'reader', 'one', 'A private question', 'sgd', 2000, ${f.status}, 'live', 'Asia/Singapore', '2026-11-30', ${f.readerId ?? null}, ${f.chosen ?? null},
      ${ts(f.offerUntil)}, ${ts(f.holdUntil)}, ${ts(f.deadlineAt)}, ${f.misses ?? 0}, ${ts(f.deliveredAt)}, ${f.question ?? null}, ${new Date(f.progressAt ?? T0)}, ${ts(f.warned)}, ${f.step ?? null},
      ${`pi_${Math.random().toString(36).slice(2)}`}, ${new Date(T0 - 10 * H)},
      ${f.deliveredAt ? admin.json({ paragraphs: ["x"], closing: "y" }) : null}, ${f.status === "checking" ? admin.json({ paragraphs: ["x"], closing: "y" }) : null}) returning id`;
  return { id: r!.id, person: p };
}
const row = async (id: string) =>
  (await admin<{ status: string; reader_id: string | null; offer_until: Date | null; hold_until: Date | null; misses: number; refund_reason: string | null; hold_warned_at: Date | null; check_notes: unknown; deadline_at: Date | null }[]>`
    select status, reader_id, offer_until, hold_until, misses, refund_reason, hold_warned_at, check_notes, deadline_at from paid_reading where id = ${id}`)[0]!;
const subjects = (to: string) => mails.filter((m) => m.to === to).map((m) => m.subject);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  const o = await person();
  await admin`insert into staff_role (user_id, role) values (${o.uid}, 'owner')`;
  ownerEmail = `${o.uid}@example.com`;
});
beforeEach(async () => {
  now = T0;
  queue = fakeQueue();
  mails.length = 0;
  await admin`delete from paid_reading`;
  await admin`update sweep_lease set next_at = now() - interval '1 hour'`;
  await seedPaidSetup();
  await seedReaderSetup();
});
afterAll(closeAll);

describe("reader timing in the sweep", () => {
  it("moves an unaccepted offer to the queue after 12 hours", async () => {
    const luna = await reader();
    const late = await reading({ status: "offered", chosen: luna.uid, offerUntil: T0 - 1, deadlineAt: T0 + 36 * H });
    const fresh = await reading({ status: "offered", chosen: luna.uid, offerUntil: T0 + H, deadlineAt: T0 + 36 * H });
    await run();
    expect(await row(late.id)).toMatchObject({ status: "queued", offer_until: null, reader_id: null });
    expect((await row(fresh.id)).status).toBe("offered");
  });

  it("returns a missed hold to the queue once, then refunds on the second miss", async () => {
    const luna = await reader();
    const first = await reading({ status: "claimed", readerId: luna.uid, holdUntil: T0 - 1, deadlineAt: T0 + 24 * H });
    const second = await reading({ status: "reader_picking", readerId: luna.uid, holdUntil: T0 - 1, deadlineAt: T0 + 24 * H, misses: 1 });
    const pastDeadline = await reading({ status: "claimed", readerId: luna.uid, holdUntil: T0 - 1, deadlineAt: T0 - 1 });
    await run();
    expect(await row(first.id)).toMatchObject({ status: "queued", reader_id: null, hold_until: null, misses: 1 });
    expect(await row(second.id)).toMatchObject({ status: "refunding", refund_reason: "no_reader" });
    expect(await row(pastDeadline.id)).toMatchObject({ status: "refunding", refund_reason: "no_reader" });
    expect(steps(queue.sent).filter((m) => (m as { step: string }).step === "refund")).toHaveLength(2);
    expect(subjects(ownerEmail)).toEqual(["Astro: a reading found no reader", "Astro: a reading found no reader"]);
    expect(mails.some((m) => m.text.includes("A private question"))).toBe(false);
  });

  it("refunds a request still waiting at the 48-hour deadline", async () => {
    const luna = await reader();
    const q = await reading({ status: "queued", deadlineAt: T0 - 1 });
    const o = await reading({ status: "offered", chosen: luna.uid, offerUntil: T0 + H, deadlineAt: T0 - 1 });
    const fine = await reading({ status: "queued", deadlineAt: T0 + H });
    await run();
    expect(await row(q.id)).toMatchObject({ status: "refunding", refund_reason: "no_reader" });
    expect(await row(o.id)).toMatchObject({ status: "refunding", refund_reason: "no_reader" });
    expect((await row(fine.id)).status).toBe("queued");
  });

  it("sends a missed follow-up to the queue, then apologises and alerts the owner", async () => {
    const luna = await reader();
    const f = await reading({ status: "follow_up", readerId: luna.uid, holdUntil: T0 - 1, deliveredAt: T0 - 72 * H, question: "And then?" });
    await run();
    const queued = await row(f.id);
    expect(queued).toMatchObject({ status: "follow_up", reader_id: null, misses: 1 });
    expect(queued.hold_until!.getTime()).toBe(T0 + 48 * H);
    // Only the hourly queue email (it's open to any reader now); nobody is told it was missed yet.
    expect(mails.map((m) => m.subject)).toEqual(["Reading requests are waiting on Astro"]);
    now = T0 + 49 * H;
    await run();
    expect(await row(f.id)).toMatchObject({ status: "follow_up", reader_id: null, hold_until: null, misses: 2 });
    expect(subjects(`${f.person.uid}@example.com`)).toEqual(["Your follow-up is taking longer"]);
    expect(subjects(ownerEmail)).toEqual(["Astro: a follow-up wasn't answered"]);
    mails.length = 0;
    await run();
    expect(mails).toEqual([]);
  });

  it("warns a reader 2 hours before their hold ends, once", async () => {
    const luna = await reader();
    const soon = await reading({ status: "claimed", readerId: luna.uid, holdUntil: T0 + H, deadlineAt: T0 + 24 * H });
    await reading({ status: "claimed", readerId: luna.uid, holdUntil: T0 + 3 * H, deadlineAt: T0 + 24 * H });
    await run();
    expect(subjects(`${luna.uid}@example.com`)).toEqual(["Your hold on a reading ends soon"]);
    expect((await row(soon.id)).hold_warned_at).not.toBeNull();
    await run();
    expect(subjects(`${luna.uid}@example.com`)).toHaveLength(1);
  });

  it("sends each reader at most one queue email an hour", async () => {
    const luna = await reader();
    const resting = await reader("Sol", false);
    for (let i = 0; i < 3; i++) await reading({ status: "queued", deadlineAt: T0 + 24 * H, progressAt: T0 - 60_000 });
    await run();
    const digest = mails.filter((m) => m.to === `${luna.uid}@example.com`);
    expect(digest.map((m) => m.subject)).toEqual(["Reading requests are waiting on Astro"]);
    expect(digest[0]!.text).toContain("3");
    expect(subjects(`${resting.uid}@example.com`)).toEqual([]);
    await reading({ status: "queued", deadlineAt: T0 + 24 * H, progressAt: T0 + 60_000 });
    now = T0 + 30 * 60_000;
    await run();
    expect(subjects(`${luna.uid}@example.com`)).toHaveLength(1);
    now = T0 + 61 * 60_000;
    await run();
    const later = mails.filter((m) => m.to === `${luna.uid}@example.com`);
    expect(later).toHaveLength(2);
    expect(later[1]!.text).toContain("Requests waiting in the open queue: 1.");
  });

  it("gives a reply stuck in checking back to its reader after 35 minutes", async () => {
    const luna = await reader();
    const stuck = await reading({ status: "checking", readerId: luna.uid, step: "screen_1", holdUntil: T0 + 5 * H, deadlineAt: T0 + 24 * H, progressAt: T0 - 36 * 60_000 });
    const busy = await reading({ status: "checking", readerId: luna.uid, step: "screen_2", holdUntil: T0 + 5 * H, deadlineAt: T0 + 24 * H, progressAt: T0 - 5 * 60_000 });
    await run();
    expect(await row(stuck.id)).toMatchObject({ status: "claimed", check_notes: { kind: "no_service" } });
    expect((await row(busy.id)).status).toBe("checking");
  });

  it("hands a reader reading the person left unpicked to the readers when the sweep picks its cards", async () => {
    const p = await person();
    const r = await awaitingReading(p.uid, { kind: "reader", pickedBy: "person", spread: "one", amount: 2000 });
    const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: 2000, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { reading_id: r.id } } } });
    await createApp({ db: () => http, fetch: fakeStripe().fetch }).request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(fakeQueue()));
    await admin`update paid_reading set paid_at = ${new Date(T0 - 8 * 24 * H)} where id = ${r.id}`;
    const out = await run();
    expect(out.autoPicked).toBe(1);
    const after = await row(r.id);
    expect(after.status).toBe("queued");
    expect(after.deadline_at!.getTime()).toBe(T0 + 48 * H);
    expect(steps(queue.sent)).toEqual([]);
  });

  it("handles at most 20 readings in one run", async () => {
    const luna = await reader();
    for (let i = 0; i < 25; i++) await reading({ status: "offered", chosen: luna.uid, offerUntil: T0 - 1, deadlineAt: T0 + 24 * H });
    await run(); // warm
    await admin`update paid_reading set status = 'offered', offer_until = ${new Date(T0 - 1)} where status = 'queued'`;
    const c0 = process.cpuUsage();
    await run();
    const used = process.cpuUsage(c0);
    if (process.env.CPU_REPORT) console.log(`cpu reader sweep (20 readings, includes the local database stand-in): ${((used.user + used.system) / 1000).toFixed(1)} ms`);
    const [c] = await admin<{ n: number }[]>`select count(*)::int as n from paid_reading where status = 'queued'`;
    expect(c!.n).toBe(20);
  });
});
