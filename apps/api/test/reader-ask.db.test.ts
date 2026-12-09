import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, readerWithProfile, seedPaidSetup, seedReaderSetup, steps, stripeSignature } from "./paid-fixtures";

const H = 3_600_000;
let stripe = fakeStripe();
let queue = fakeQueue();
let now = Date.now();
const app = () => createApp({ db: () => http, fetch: stripe.fetch, now: () => now });
const call = (path: string, init: { method?: string; body?: unknown; cookie?: string } = {}) =>
  app().request(
    path,
    {
      method: init.method ?? "GET",
      headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body)
    },
    paidEnv(queue)
  );
const options = async (cookie: string, kind = "reader") => (await (await call(`/api/ask/options?kind=${kind}`, { cookie })).json()) as Record<string, unknown> & { state: string; readers: { id: string; displayName: string }[] };
const ask = (cookie: string, body: Record<string, unknown>) => call("/api/ask", { method: "POST", body: { question: "Where is my career going?", spread: "three", ...body }, cookie });
async function paid(r: { id: string; session: string }, amount: number) {
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: amount, currency: "sgd", payment_intent: `pi_${r.id.slice(0, 8)}`, metadata: { reading_id: r.id } } } });
  const res = await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
  expect(res.status).toBe(200);
}
const row = async (id: string) =>
  (await admin<{ status: string; offer_until: Date | null; deadline_at: Date | null; picked_at: Date | null; draw_session_id: string | null }[]>`select status, offer_until, deadline_at, picked_at, draw_session_id from paid_reading where id = ${id}`)[0]!;
const today = async () => (await admin<{ d: string }[]>`select (now() at time zone 'Asia/Singapore')::date::text as d`)[0]!.d;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  now = Date.now();
  await seedPaidSetup();
  await seedReaderSetup();
});
afterAll(closeAll);

describe("reader reading options", () => {
  it("offers only approved readers who are taking requests, and is paused without one", async () => {
    const p = await person();
    expect((await options(p.cookie)).state).toBe("paused");
    const luna = await readerWithProfile(person);
    const unapproved = await readerWithProfile(person, { approved: false, name: "Nova" });
    const resting = await readerWithProfile(person, { taking: false, name: "Sol" });
    const revoked = await readerWithProfile(person, { name: "Ash" });
    await admin`update reader_role set revoked_at = now() where user_id = ${revoked.uid}`;
    const o = await options(p.cookie);
    expect(o).toMatchObject({ state: "open", currency: "sgd", prices: { one: 2000, three: 3500 }, acceptHours: 12, deadlineHours: 48, limit: 5 });
    expect(o.readers).toEqual([{ id: luna.uid, displayName: "Luna", bio: "Gentle, practical readings.", focus: ["love", "career"], languages: ["en"], rating: null, readsOracle: false }]);
    expect(JSON.stringify(o)).not.toContain(unapproved.uid);
    expect(JSON.stringify(o)).not.toContain(resting.uid);
    await seedReaderSetup({ onSale: false });
    await admin`update reader_profile set taking_requests = true where user_id = ${luna.uid}`;
    expect((await options(p.cookie)).state).toBe("paused");
  });

  it("charges the reader price and counts against the reader daily limit, not the AI one", async () => {
    const p = await person();
    await readerWithProfile(person);
    const res = await ask(p.cookie, { kind: "reader", pickedBy: "reader" });
    expect(res.status).toBe(200);
    expect(stripe.calls[0]!.body.get("line_items[0][price]")).toBe("price_r_sgd_three");
    const [r] = await admin<{ kind: string; amount_minor: number; picked_by: string }[]>`select kind, amount_minor, picked_by from paid_reading where user_id = ${p.uid}`;
    expect(r).toEqual({ kind: "reader", amount_minor: 3500, picked_by: "reader" });

    const d = await today();
    await admin`insert into app_setting (key, value) values ('reader_per_person_per_day', '1'::jsonb), ('ai_per_person_per_day', '1'::jsonb) on conflict (key) do update set value = excluded.value`;
    const q = await person();
    await awaitingReading(q.uid, { kind: "reader", status: "queued", day: d });
    expect((await options(q.cookie)).state).toBe("limit");
    expect((await options(q.cookie, "ai")).state).toBe("open");
    const a = await person();
    await awaitingReading(a.uid, { kind: "ai", status: "ready", day: d });
    expect((await options(a.cookie, "ai")).state).toBe("limit");
    expect((await options(a.cookie)).state).toBe("open");
    await admin`delete from app_setting where key in ('reader_per_person_per_day', 'ai_per_person_per_day')`;
  });
});

describe("paying for a reader reading", () => {
  it("refuses a chosen reader who stopped taking requests between loading Ask and paying", async () => {
    const p = await person();
    const luna = await readerWithProfile(person);
    await readerWithProfile(person, { name: "Nova" });
    await admin`update reader_profile set taking_requests = false where user_id = ${luna.uid}`;
    const res = await ask(p.cookie, { kind: "reader", readerId: luna.uid, pickedBy: "person" });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: string }).error).toBe("reader_unavailable");
    expect(stripe.calls).toHaveLength(0);
    expect((await ask(p.cookie, { kind: "reader", readerId: p.uid })).status).toBe(422);
  });

  it("sends a 'person picks' reading to picking, and a 'reader picks' reading straight to its reader", async () => {
    const p = await person();
    const luna = await readerWithProfile(person);
    const picks = await awaitingReading(p.uid, { kind: "reader", pickedBy: "person", chosen: luna.uid, amount: 3500 });
    const chosen = await awaitingReading(p.uid, { kind: "reader", pickedBy: "reader", chosen: luna.uid, amount: 3500 });
    const anyone = await awaitingReading(p.uid, { kind: "reader", pickedBy: "reader", amount: 3500 });
    for (const r of [picks, chosen, anyone]) await paid(r, 3500);
    expect(await row(picks.id)).toMatchObject({ status: "picking", offer_until: null, deadline_at: null });
    expect((await row(picks.id)).draw_session_id).not.toBeNull();
    const c = await row(chosen.id);
    expect(c.status).toBe("offered");
    expect(c.offer_until!.getTime()).toBe(now + 12 * H);
    expect(c.deadline_at!.getTime()).toBe(now + 48 * H);
    expect(c.draw_session_id).toBeNull();
    const q = await row(anyone.id);
    expect(q).toMatchObject({ status: "queued", offer_until: null });
    expect(q.deadline_at!.getTime()).toBe(now + 48 * H);
    expect(steps(queue.sent)).toEqual([]);
  });

  it("starts the deadline when the cards are picked, or at payment when the reader picks", async () => {
    const p = await person();
    const luna = await readerWithProfile(person);
    const r = await awaitingReading(p.uid, { kind: "reader", pickedBy: "person", chosen: luna.uid, spread: "one", amount: 2000 });
    await paid(r, 2000);
    now += 2 * H;
    const res = await call(`/api/ask/${r.id}/pick`, { method: "POST", body: { stage: "single", positions: [3] }, cookie: p.cookie });
    expect(res.status).toBe(200);
    const after = await row(r.id);
    expect(after.status).toBe("offered");
    expect(after.picked_at!.getTime()).toBe(now);
    expect(after.deadline_at!.getTime()).toBe(now + 48 * H);
    expect(after.offer_until!.getTime()).toBe(now + 12 * H);
    expect(steps(queue.sent)).toEqual([]);
  });
});
