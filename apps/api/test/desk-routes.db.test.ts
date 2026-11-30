import { majors, minors } from "@astro/cards";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, paidEnv, readerWithProfile, seedPaidSetup, seedReaderSetup, steps } from "./paid-fixtures";

const H = 3_600_000;
let now = Date.parse("2026-11-30T02:00:00Z");
let queue = fakeQueue();
const app = () => createApp({ db: () => http, fetch: fakeStripe().fetch, now: () => now });
const call = (method: string, path: string, cookie?: string, body?: unknown) =>
  app().request(
    path,
    { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) },
    paidEnv(queue)
  );
const json = async (res: Response) => (await res.json()) as Record<string, unknown>;
const REPLY = { paragraphs: ["The Star: trust it.", "The Two of Cups: people matter.", "The Chariot reversed: go slow."], closing: "What first?" };
const SIX = [majors[0]!.id, minors[0]!.id, majors[1]!.id, minors[1]!.id, majors[2]!.id, minors[2]!.id].map((card) => ({ card, reversed: false }));

async function reader(name = "Luna") {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  await admin`update reader_profile set check_locked = false where user_id = ${r.uid}`;
  return r;
}
async function request(status: string, f: { readerId?: string | null; chosen?: string | null; pickedBy?: string; delivered?: boolean; userId?: string } = {}) {
  const p = f.userId ? { uid: f.userId } : await person();
  if (!f.userId) await admin`update "user" set name = 'Mei Tan' where id = ${p.uid}`;
  const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id, chosen_reader_id, picked_by,
      offer_until, hold_until, deadline_at, reply, delivered_at, follow_up_until, follow_up_question, payment_intent)
    values (${p.uid}, 'reader', 'three', 'Where is this going?', 'sgd', 3500, ${status}, 'live', 'Asia/Singapore', '2026-11-30', ${f.readerId ?? null}, ${f.chosen ?? null}, ${f.pickedBy ?? "reader"},
      ${status === "offered" ? new Date(now + 10 * H) : null}, ${f.readerId ? new Date(now + 20 * H) : null}, ${new Date(now + 40 * H)},
      ${f.delivered ? admin.json(REPLY) : null}, ${f.delivered ? new Date(now - H) : null}, ${f.delivered ? new Date(now + 6 * 24 * H) : null}, ${status === "follow_up" ? "And then?" : null}, ${`pi_${Math.random().toString(36).slice(2)}`}) returning id`;
  return r!.id;
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  now += 2 * 60_000; // a fresh rate-limit window for each test
  await seedPaidSetup();
  await seedReaderSetup();
});
afterAll(closeAll);

const routes = (id: string) =>
  [
    ["GET", "/api/desk"],
    ["GET", "/api/desk/earnings"],
    ["GET", `/api/desk/${id}`],
    ["POST", `/api/desk/${id}/accept`, {}],
    ["POST", `/api/desk/${id}/pass`, {}],
    ["POST", `/api/desk/${id}/claim`, {}],
    ["POST", `/api/desk/${id}/release`, {}],
    ["POST", `/api/desk/${id}/pick`, { stage: "majors", positions: [0, 1, 2] }],
    ["POST", `/api/desk/${id}/own-deck`, { positions: SIX }],
    ["PUT", `/api/desk/${id}/draft`, REPLY],
    ["POST", `/api/desk/${id}/send`, { ...REPLY, check: false }],
    ["POST", `/api/desk/${id}/follow-up`, { answer: "Rest.", check: false }],
    ["PUT", "/api/desk/profile", { displayName: "Luna", bio: "Kind.", focus: ["love"] }],
    ["PUT", "/api/desk/switches", { takingRequests: true, checkDefault: true }]
  ] as [string, string, unknown?][];

describe("desk routes: who may call them", () => {
  it("answers 401 when signed out and 404 to someone who isn't a reader", async () => {
    const id = await request("queued");
    const plain = await person();
    for (const [method, path, body] of routes(id)) {
      expect((await call(method, path, undefined, body)).status, `${method} ${path}`).toBe(401);
      expect((await call(method, path, plain.cookie, body)).status, `${method} ${path}`).toBe(404);
    }
  });

  it("answers 404 for another reader's request", async () => {
    const luna = await reader();
    const nova = await reader("Nova");
    const id = await request("claimed", { readerId: nova.uid, pickedBy: "person" });
    for (const [method, path, body] of routes(id).filter(([, p]) => p.includes(id) && !p.endsWith("/claim") && !p.endsWith("/accept") && !p.endsWith("/pass") && !p.endsWith("/release")))
      expect((await call(method, path, luna.cookie, body)).status, `${method} ${path}`).toBe(404);
    for (const verb of ["accept", "pass", "claim", "release"]) expect((await call("POST", `/api/desk/${id}/${verb}`, luna.cookie, {})).status, verb).toBe(409);
  });

  it("refuses a page from another site", async () => {
    const luna = await reader();
    const id = await request("queued");
    const res = await app().request(`/api/desk/${id}/claim`, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/json", cookie: luna.cookie }, body: "{}" }, paidEnv(queue));
    expect(res.status).toBe(403);
  });

  it("limits a reader to 60 desk calls a minute", async () => {
    const luna = await reader();
    for (let i = 0; i < 60; i++) expect((await call("GET", "/api/desk", luna.cookie)).status).toBe(200);
    expect((await call("GET", "/api/desk", luna.cookie)).status).toBe(429);
    now += 61_000;
    expect((await call("GET", "/api/desk", luna.cookie)).status).toBe(200);
  });

  it("names the bad fields in a 400", async () => {
    const luna = await reader();
    const id = await request("claimed", { readerId: luna.uid, pickedBy: "person" });
    const res = await call("POST", `/api/desk/${id}/send`, luna.cookie, { paragraphs: "nope", check: "yes" });
    expect(res.status).toBe(400);
    expect(await json(res)).toMatchObject({ error: "invalid_input", fields: expect.arrayContaining(["paragraphs", "closing", "check"]) });
    const bad = await call("PUT", "/api/desk/switches", luna.cookie, { takingRequests: 1 });
    expect(await json(bad)).toMatchObject({ error: "invalid_input", fields: expect.arrayContaining(["takingRequests"]) });
  });
});

describe("desk routes: the work", () => {
  it("shows the desk with lists, switches and this month's total", async () => {
    const luna = await reader();
    const q = await request("queued");
    const res = await call("GET", "/api/desk", luna.cookie);
    expect(res.status).toBe(200);
    const d = await json(res);
    expect(d).toMatchObject({ accepted: true, switches: { takingRequests: true, checkDefault: true, checkLocked: false }, profile: { displayName: "Luna", approved: true }, monthTotal: [] });
    expect((d.lists as { queue: { id: string }[] }).queue.map((x) => x.id)).toContain(q);
    expect(JSON.stringify(d.lists)).not.toContain("Where is this going?");
  });

  it("claims, draws from its own deck, saves a draft and sends", async () => {
    const luna = await reader();
    const id = await request("queued");
    expect((await call("POST", `/api/desk/${id}/claim`, luna.cookie, {})).status).toBe(200);
    const picking = await json(await call("GET", `/api/desk/${id}`, luna.cookie));
    expect(picking).toMatchObject({ firstName: "Mei", question: "Where is this going?", status: "reader_picking", spread: "three", cards: [] });
    expect(JSON.stringify(picking)).not.toContain("@");
    expect((await call("POST", `/api/desk/${id}/own-deck`, luna.cookie, { positions: SIX })).status).toBe(200);
    const view = await json(await call("GET", `/api/desk/${id}`, luna.cookie));
    expect(view).toMatchObject({ status: "claimed", drawSource: "reader_deck", locked: false });
    expect((view.cards as { name: string; meaning: string }[])).toHaveLength(6);
    expect((view.cards as { meaning: string }[])[0]!.meaning.length).toBeGreaterThan(10);
    expect((await call("PUT", `/api/desk/${id}/draft`, luna.cookie, REPLY)).status).toBe(200);
    expect((await json(await call("GET", `/api/desk/${id}`, luna.cookie))).draft).toEqual(REPLY);
    const contact = await call("POST", `/api/desk/${id}/send`, luna.cookie, { ...REPLY, closing: "Mail me@luna.co", check: false });
    expect(contact.status).toBe(422);
    expect(await json(contact)).toEqual({ error: "contact_details", box: "closing" });
    const sent = await call("POST", `/api/desk/${id}/send`, luna.cookie, { ...REPLY, check: false });
    expect(sent.status).toBe(200);
    expect(await json(sent)).toEqual({ status: "ready" });
  });

  it("accepts and passes offers, picks from the sealed deck and releases", async () => {
    const luna = await reader();
    const o1 = await request("offered", { chosen: luna.uid });
    const o2 = await request("offered", { chosen: luna.uid });
    expect((await call("POST", `/api/desk/${o1}/accept`, luna.cookie, {})).status).toBe(200);
    expect((await call("POST", `/api/desk/${o2}/pass`, luna.cookie, {})).status).toBe(200);
    const pick = await call("POST", `/api/desk/${o1}/pick`, luna.cookie, { stage: "majors", positions: [0, 1, 2] });
    expect(pick.status).toBe(200);
    expect(((await json(pick)).cards as unknown[]).length).toBe(3);
    expect((await call("POST", `/api/desk/${o1}/pick`, luna.cookie, { stage: "minors", positions: [0, 1] })).status).toBe(400);
    expect((await call("POST", `/api/desk/${o1}/release`, luna.cookie, {})).status).toBe(200);
  });

  it("answers a follow-up", async () => {
    const luna = await reader();
    const id = await request("follow_up", { readerId: luna.uid, delivered: true });
    const view = await json(await call("GET", `/api/desk/${id}`, luna.cookie));
    expect(view).toMatchObject({ status: "follow_up", followUp: { question: "And then?" }, reply: REPLY });
    const res = await call("POST", `/api/desk/${id}/follow-up`, luna.cookie, { answer: "Take one small step.", check: false });
    expect(await json(res)).toEqual({ status: "answered" });
  });

  it("saves a profile change for approval and tells the owner, and sets the switches", async () => {
    const luna = await reader();
    const o = await person();
    await admin`insert into staff_role (user_id, role) values (${o.uid}, 'owner') on conflict do nothing`;
    const res = await call("PUT", "/api/desk/profile", luna.cookie, { displayName: "Luna Star", bio: "Twenty years with the cards.", focus: ["love", "career"] });
    expect(res.status).toBe(200);
    const [p] = await admin<{ display_name: string; pending_display_name: string; pending_bio: string; pending_focus: string[] }[]>`select display_name, pending_display_name, pending_bio, pending_focus from reader_profile where user_id = ${luna.uid}`;
    expect(p).toEqual({ display_name: "Luna", pending_display_name: "Luna Star", pending_bio: "Twenty years with the cards.", pending_focus: ["love", "career"] });
    const [mail] = await admin<{ subject: string; text: string }[]>`select subject, text from mail_outbox where "to" = ${`${o.uid}@example.com`} order by created_at desc limit 1`;
    expect(mail).toMatchObject({ subject: "Astro: a reader profile is waiting" });
    expect((await call("PUT", "/api/desk/profile", luna.cookie, { displayName: "Call 9123 4567", bio: "", focus: [] })).status).toBe(422);
    expect((await call("PUT", "/api/desk/profile", luna.cookie, { displayName: "L", bio: "", focus: [] })).status).toBe(400);
    expect((await call("PUT", "/api/desk/profile", luna.cookie, { displayName: "Luna", bio: "", focus: ["love", "career", "growth", "family"] })).status).toBe(400);
    expect((await call("PUT", "/api/desk/switches", luna.cookie, { takingRequests: false, checkDefault: false })).status).toBe(200);
    const [s] = await admin<{ taking_requests: boolean; check_default: boolean }[]>`select taking_requests, check_default from reader_profile where user_id = ${luna.uid}`;
    expect(s).toEqual({ taking_requests: false, check_default: false });
  });

  it("shows the reader's earnings", async () => {
    const luna = await reader();
    const res = await call("GET", "/api/desk/earnings", luna.cookie);
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ lines: [], payouts: [] });
  });
});

describe("person routes for reader readings", () => {
  it("shows the reader's name and timing, cancels while waiting, and asks a follow-up", async () => {
    const luna = await reader();
    const p = await person();
    const waiting = await request("offered", { chosen: luna.uid, userId: p.uid });
    const view = await json(await call("GET", `/api/ask/${waiting}`, p.cookie));
    expect(view).toMatchObject({ kind: "reader", readerName: "Luna", pickedBy: "reader", status: "offered", canCancel: true, followUp: null });
    expect(view.offerUntil).toBeTruthy();
    expect(view.deadlineAt).toBeTruthy();
    expect(JSON.stringify(view)).not.toContain(luna.uid);
    expect((await call("POST", `/api/ask/${waiting}/cancel`, p.cookie, {})).status).toBe(200);
    expect(steps(queue.sent)).toEqual([{ readingId: waiting, step: "refund", tries: 0 }]);
    expect((await call("POST", `/api/ask/${waiting}/cancel`, p.cookie, {})).status).toBe(409);

    const done = await request("ready", { readerId: luna.uid, delivered: true, userId: p.uid });
    const ready = await json(await call("GET", `/api/ask/${done}`, p.cookie));
    expect(ready).toMatchObject({ status: "ready", reply: REPLY, canCancel: false, followUp: { question: null, answer: null } });
    expect((await call("POST", `/api/ask/${done}/follow-up`, p.cookie, { question: "What should I do first?" })).status).toBe(200);
    expect((await call("POST", `/api/ask/${done}/follow-up`, p.cookie, { question: "" })).status).toBe(400);
    const other = await person();
    expect((await call("POST", `/api/ask/${done}/follow-up`, other.cookie, { question: "Hi?" })).status).toBe(404);
  });
});
