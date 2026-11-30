import { accept, claim, deskLists, pass, release, routeRequest } from "@astro/app-core/paid/reader/desk";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { admin, closeAll, dbUrl, http, person } from "./helpers";
import { readerWithProfile, seedReaderSetup } from "./paid-fixtures";

const H = 3_600_000;
const NOW = new Date("2026-11-30T02:00:00Z");
const QUESTION = "Will the new job suit me?";
const mails: { to: string; subject: string; text: string }[] = [];
const notify = { mail: async (m: { to: string; subject: string; text: string }) => void mails.push(m), appUrl: "https://app.test" };

/** An active reader: approved profile, taking requests, guidelines accepted. */
async function reader(name = "Luna") {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  return r;
}
async function request({ status = "queued", chosen = null as string | null, pickedBy = "person", deadlineHours = 48, readerId = null as string | null } = {}) {
  const p = await person();
  await admin`update "user" set name = 'Mei Lin Tan' where id = ${p.uid}`;
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, chosen_reader_id, reader_id, deadline_at, paid_at)
    values (${p.uid}, 'reader', 'three', ${QUESTION}, 'sgd', 3500, ${status}, 'live', 'Asia/Singapore', '2026-11-30', ${pickedBy}, ${chosen}, ${readerId}, ${new Date(NOW.getTime() + deadlineHours * H)}, ${NOW}) returning id`;
  return { id: r!.id, person: p };
}
const row = async (id: string) =>
  (await admin<{ status: string; reader_id: string | null; hold_until: Date | null; offer_until: Date | null; misses: number }[]>`select status, reader_id, hold_until, offer_until, misses from paid_reading where id = ${id}`)[0]!;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; message?: string }) => `${e.status} ${e.message}`);

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  mails.length = 0;
  await seedReaderSetup();
});
afterAll(closeAll);

describe("reader desk", () => {
  it("lets exactly one of two readers claim the same request", async () => {
    const a = await reader("Ana");
    const b = await reader("Bea");
    const r = await request();
    const out = await Promise.all([code(claim(http, a.uid, r.id, NOW)), code(claim(http, b.uid, r.id, NOW))]);
    expect(out.sort()).toEqual([200, "409 taken"]);
    expect((await row(r.id)).status).toBe("claimed");
  });

  it("lets the chosen reader accept or pass; a pass moves it to the queue", async () => {
    const luna = await reader();
    const other = await reader("Nova");
    const r1 = await request({ chosen: luna.uid });
    expect(await routeRequest(http, notify, r1.id, NOW)).toBe("offered");
    expect((await row(r1.id)).offer_until!.getTime()).toBe(NOW.getTime() + 12 * H);
    expect(mails.map((m) => m.to)).toEqual([`${luna.uid}@example.com`]);
    expect(mails[0]!.text).toContain("Mei");
    expect(mails[0]!.text).not.toContain(QUESTION);
    expect(mails[0]!.text).not.toContain("Tan");
    expect(mails[0]!.text).toContain("https://app.test/desk");
    expect(await code(accept(http, other.uid, r1.id, NOW))).toBe("409 taken");
    await accept(http, luna.uid, r1.id, NOW);
    expect(await row(r1.id)).toMatchObject({ status: "claimed", reader_id: luna.uid, offer_until: null });

    const r2 = await request({ chosen: luna.uid });
    await routeRequest(http, notify, r2.id, NOW);
    await pass(http, luna.uid, r2.id, NOW);
    expect(await row(r2.id)).toMatchObject({ status: "queued", reader_id: null, offer_until: null, misses: 0 });
    expect(await code(accept(http, luna.uid, r2.id, NOW))).toBe("409 taken");
  });

  it("hides the question from the queue until a reader claims it", async () => {
    const luna = await reader();
    const r = await request();
    const before = await deskLists(http, luna.uid, NOW);
    const item = before.queue.find((q) => q.id === r.id);
    expect(item).toMatchObject({ id: r.id, firstName: "Mei", spread: "three" });
    expect(JSON.stringify(before.queue)).not.toContain(QUESTION);
    expect(JSON.stringify(before)).not.toContain("@");
    await claim(http, luna.uid, r.id, NOW);
    const after = await deskLists(http, luna.uid, NOW);
    expect(after.queue.find((q) => q.id === r.id)).toBeUndefined();
    expect(after.mine.find((m) => m.id === r.id)).toMatchObject({ question: QUESTION, firstName: "Mei", status: "claimed" });
  });

  it("holds a claim for 24 hours but never past the 48-hour deadline", async () => {
    const luna = await reader();
    const roomy = await request();
    await claim(http, luna.uid, roomy.id, NOW);
    expect((await row(roomy.id)).hold_until!.getTime()).toBe(NOW.getTime() + 24 * H);
    const tight = await request({ deadlineHours: 5 });
    await claim(http, luna.uid, tight.id, NOW);
    expect((await row(tight.id)).hold_until!.getTime()).toBe(NOW.getTime() + 5 * H);
  });

  it("starts a reader-picks request in reader_picking", async () => {
    const luna = await reader();
    const r = await request({ pickedBy: "reader" });
    await claim(http, luna.uid, r.id, NOW);
    expect((await row(r.id)).status).toBe("reader_picking");
  });

  it("counts a release as a miss and puts it back in the queue", async () => {
    const luna = await reader();
    const other = await reader("Nova");
    const r = await request();
    await claim(http, luna.uid, r.id, NOW);
    expect(await code(release(http, other.uid, r.id, NOW))).toBe("409 taken");
    await admin`update paid_reading set reply_draft = '{"paragraphs":["half"],"closing":""}'::jsonb where id = ${r.id}`;
    await release(http, luna.uid, r.id, NOW);
    expect(await row(r.id)).toMatchObject({ status: "queued", reader_id: null, hold_until: null, misses: 1 });
    expect((await admin`select reply_draft from paid_reading where id = ${r.id}`)[0]!.reply_draft).toBeNull();
  });

  it("refuses a reader whose role was revoked or who hasn't accepted the guidelines", async () => {
    const r = await request();
    const fresh = await readerWithProfile(person, { name: "New" });
    expect(await code(claim(http, fresh.uid, r.id, NOW))).toBe("404 not_found");
    const gone = await reader("Gone");
    await admin`update reader_role set revoked_at = now() where user_id = ${gone.uid}`;
    expect(await code(claim(http, gone.uid, r.id, NOW))).toBe("404 not_found");
    expect(await code(deskLists(http, gone.uid, NOW))).toBe("404 not_found");
    expect((await row(r.id)).status).toBe("queued");
  });

  it("never lets a reader claim their own request", async () => {
    const luna = await reader();
    const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, deadline_at)
      values (${luna.uid}, 'reader', 'one', 'Mine?', 'sgd', 2000, 'queued', 'live', 'Asia/Singapore', '2026-11-30', ${new Date(NOW.getTime() + 48 * H)}) returning id`;
    expect(await code(claim(http, luna.uid, r!.id, NOW))).toBe("409 taken");
    expect((await deskLists(http, luna.uid, NOW)).queue.find((q) => q.id === r!.id)).toBeUndefined();
  });

  it("lets any reader claim an open follow-up, seeing the original reading", async () => {
    const luna = await reader();
    const p = await person();
    await admin`update "user" set name = 'Ana' where id = ${p.uid}`;
    const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, follow_up_question, hold_until, misses, reply, delivered_at)
      values (${p.uid}, 'reader', 'one', ${QUESTION}, 'sgd', 2000, 'follow_up', 'live', 'Asia/Singapore', '2026-11-30', 'And after that?', ${new Date(NOW.getTime() + 10 * H)}, 1, '{"paragraphs":["The reading."],"closing":"?"}'::jsonb, ${new Date(NOW.getTime() - 48 * H)}) returning id`;
    const before = await deskLists(http, luna.uid, NOW);
    expect(before.queue.find((q) => q.id === r!.id)).toMatchObject({ followUp: true, firstName: "Ana" });
    expect(JSON.stringify(before.queue)).not.toContain("And after that?");
    await claim(http, luna.uid, r!.id, NOW);
    const after = await row(r!.id);
    expect(after).toMatchObject({ status: "follow_up", reader_id: luna.uid });
    expect(after.hold_until!.getTime()).toBe(NOW.getTime() + 10 * H);
    expect((await deskLists(http, luna.uid, NOW)).mine.find((m) => m.id === r!.id)).toMatchObject({ question: QUESTION, followUpQuestion: "And after that?", status: "follow_up" });
  });
});
