import { cancelWaiting } from "@astro/app-core/paid/checkout";
import { claim, setTaking } from "@astro/app-core/paid/reader/desk";
import { giveUpReaderRole } from "@astro/app-core/readers";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, http, person } from "./helpers";
import { readerWithProfile, seedReaderSetup, steps } from "./paid-fixtures";

const H = 3_600_000;
const NOW = new Date("2026-11-30T02:00:00Z");
let sent: unknown[] = [];
const send = async (m: unknown) => void sent.push(m);

async function reader(name = "Luna") {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  return r;
}
async function reading(status: string, f: { readerId?: string | null; chosen?: string | null; delivered?: boolean } = {}) {
  const p = await person();
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id, chosen_reader_id, offer_until, hold_until, deadline_at, payment_intent, reply_draft, reply, follow_up_question, step)
    values (${p.uid}, 'reader', 'one', 'Q?', 'sgd', 2000, ${status}, 'live', 'Asia/Singapore', '2026-11-30', ${f.readerId ?? null}, ${f.chosen ?? null},
      ${status === "offered" ? new Date(NOW.getTime() + H) : null}, ${f.readerId ? new Date(NOW.getTime() + 20 * H) : null}, ${new Date(NOW.getTime() + 40 * H)}, ${`pi_${Math.random().toString(36).slice(2)}`},
      ${f.readerId && !f.delivered ? admin.json({ paragraphs: ["half"], closing: "?" }) : null}, ${f.delivered ? admin.json({ paragraphs: ["done"], closing: "?" }) : null}, ${f.delivered ? "And then?" : null}, ${status === "checking" ? "screen_1" : null}) returning id`;
  return { id: r!.id, person: p };
}
const row = async (id: string) =>
  (await admin<{ status: string; reader_id: string | null; refund_reason: string | null; reply_draft: unknown; misses: number; offer_until: Date | null; step: string | null }[]>`select status, reader_id, refund_reason, reply_draft, misses, offer_until, step from paid_reading where id = ${id}`)[0]!;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string }) => `${e.status} ${e.code}`);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  sent = [];
  await seedReaderSetup();
});
afterAll(closeAll);

describe("cancelling while waiting", () => {
  it("cancels and refunds a waiting request", async () => {
    const luna = await reader();
    const q = await reading("queued");
    await cancelWaiting(http, send, q.person.uid, q.id, NOW);
    expect(await row(q.id)).toMatchObject({ status: "refunding", refund_reason: "cancelled" });
    expect(steps(sent)).toEqual([{ readingId: q.id, step: "refund", tries: 0 }]);
    const o = await reading("offered", { chosen: luna.uid });
    await cancelWaiting(http, send, o.person.uid, o.id, NOW);
    expect((await row(o.id)).status).toBe("refunding");
    const taken = await reading("claimed", { readerId: luna.uid });
    expect(await code(cancelWaiting(http, send, taken.person.uid, taken.id, NOW))).toBe("409 taken");
    expect(await code(cancelWaiting(http, send, (await person()).uid, q.id, NOW))).toBe("404 not_found");
  });

  it("never both cancels and claims when they race", async () => {
    const luna = await reader();
    for (let i = 0; i < 5; i++) {
      const q = await reading("queued");
      const [c, k] = await Promise.all([code(cancelWaiting(http, send, q.person.uid, q.id, NOW)), code(claim(http, luna.uid, q.id, NOW))]);
      const r = await row(q.id);
      expect([c, k].filter((x) => x === 200)).toHaveLength(1);
      if (c === 200) expect(r).toMatchObject({ status: "refunding", reader_id: null });
      else expect(r).toMatchObject({ status: "claimed", reader_id: luna.uid });
    }
  });
});

describe("readers leaving mid-request", () => {
  it("returns a revoked reader's requests to the queue at once", async () => {
    const luna = await reader();
    const offered = await reading("offered", { chosen: luna.uid });
    const held = await reading("claimed", { readerId: luna.uid });
    const checking = await reading("checking", { readerId: luna.uid });
    const followUp = await reading("follow_up", { readerId: luna.uid, delivered: true });
    const other = await reader("Nova");
    const theirs = await reading("claimed", { readerId: other.uid });
    await giveUpReaderRole(http, luna.uid);
    expect(await row(offered.id)).toMatchObject({ status: "queued", offer_until: null });
    expect(await row(held.id)).toMatchObject({ status: "queued", reader_id: null, reply_draft: null, misses: 0 });
    expect(await row(checking.id)).toMatchObject({ status: "queued", reader_id: null, reply_draft: null, step: null });
    expect(await row(followUp.id)).toMatchObject({ status: "follow_up", reader_id: null });
    expect(await row(theirs.id)).toMatchObject({ status: "claimed", reader_id: other.uid });
  });

  it("moves only offered requests when a reader stops taking requests", async () => {
    const luna = await reader();
    const offered = await reading("offered", { chosen: luna.uid });
    const held = await reading("claimed", { readerId: luna.uid });
    await setTaking(http, luna.uid, false, NOW);
    expect((await row(offered.id)).status).toBe("queued");
    expect(await row(held.id)).toMatchObject({ status: "claimed", reader_id: luna.uid });
    const [p] = await admin<{ taking_requests: boolean }[]>`select taking_requests from reader_profile where user_id = ${luna.uid}`;
    expect(p!.taking_requests).toBe(false);
    await setTaking(http, luna.uid, true, NOW);
    expect((await admin<{ taking_requests: boolean }[]>`select taking_requests from reader_profile where user_id = ${luna.uid}`)[0]!.taking_requests).toBe(true);
  });
});
