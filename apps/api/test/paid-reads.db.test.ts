import { neonWsOverPostgres, resetAndMigrate } from "@astro/db/testing";
import { createWsDb } from "@astro/db/ws";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, webUrl } from "./helpers";
import { awaitingReading, fakeQueue, fakeStripe, paidEnv, seedPaidSetup, stripeSignature } from "./paid-fixtures";

let queue = fakeQueue();
let proxy: Awaited<ReturnType<typeof neonWsOverPostgres>>;
const run = execution();
const app = () => createApp({ db: () => http, fetch: fakeStripe().fetch, txDb: () => createWsDb(webUrl, { wsProxy: proxy.address }) });
const get = (path: string, cookie: string) => app().request(path, { headers: { cookie } }, paidEnv(queue));
const post = async (path: string, body: unknown, cookie: string) => {
  const res = await app().request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, paidEnv(queue), run.ctx);
  await run.settle();
  return res;
};

/** A one-card paid reading, paid through the real webhook; `pickIt` picks its card (it then starts writing). */
async function paid(uid: string, cookie: string, pickIt = true) {
  const r = await awaitingReading(uid, { spread: "one", amount: 400 });
  const payload = JSON.stringify({ id: `evt_${r.id}`, type: "checkout.session.completed", data: { object: { id: r.session, payment_status: "paid", amount_total: 400, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { reading_id: r.id } } } });
  await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
  if (pickIt) await post(`/api/ask/${r.id}/pick`, { stage: "single", positions: [5] }, cookie);
  return r.id;
}

const PASSWORD = "correct horse battery staple";
/** A real account: signed up, email confirmed, signed in. */
async function member() {
  const email = `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
  const e = paidEnv(queue);
  const send = async (path: string, body: unknown) => {
    const res = await app().request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp() }, body: JSON.stringify(body) }, e, run.ctx);
    await run.settle();
    return res;
  };
  await send("/api/auth/sign-up/email", { email, password: PASSWORD, name: "Friend", timeZone: "Asia/Singapore", callbackURL: "/today" });
  const [mail] = await admin<{ text: string }[]>`select text from mail_outbox where "to" = ${email} order by created_at desc limit 1`;
  const link = new URL(/(https?:\/\/\S+)/.exec(mail!.text)![1]!);
  await app().request(link.pathname + link.search, {}, e, run.ctx);
  await run.settle();
  const res = await send("/api/auth/sign-in/email", { email, password: PASSWORD });
  const token = /astro\.session_token=([^;]+)/.exec(res.headers.getSetCookie().join("\n"))![1];
  const [u] = await admin<{ id: string }[]>`select id from "user" where email = ${email}`;
  return { uid: u!.id, cookie: `astro.session_token=${token}` };
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  proxy = await neonWsOverPostgres();
});
beforeEach(async () => {
  queue = fakeQueue();
  await seedPaidSetup();
});
afterAll(async () => {
  await proxy.close();
  await closeAll();
});

describe("paid readings on Today and in the Journal", () => {
  it("shows the oldest unfinished paid reading on Today", async () => {
    const p = await person();
    const waiting = await paid(p.uid, p.cookie, false);
    await paid(p.uid, p.cookie, true);
    const today = (await (await get("/api/today", p.cookie)).json()) as { paid: { id: string; status: string; question: string; spread: string } | null };
    expect(today.paid).toEqual({ id: waiting, status: "picking", question: "What should I focus on?", spread: "one", kind: "ai" });
  });

  it("lists paid readings in the Journal with their status, filters them, and lists the ones waiting for cards apart", async () => {
    const p = await person();
    const waiting = await paid(p.uid, p.cookie, false);
    const done = await paid(p.uid, p.cookie, true);
    await admin`update paid_reading set status = 'ready' where id = ${done}`;
    await post("/api/draw/start", { spread: "one" }, p.cookie).then(async (r) => {
      const s = (await r.json()) as { sessionId: string };
      await post("/api/draw/pick", { sessionId: s.sessionId, stage: "single", positions: [1] }, p.cookie);
    });
    const all = (await (await get("/api/journal", p.cookie)).json()) as { items: { paid?: { id: string; status: string; question: string } }[]; waiting: { id: string }[] };
    expect(all.items).toHaveLength(2);
    expect(all.items.filter((i) => i.paid).map((i) => i.paid)).toEqual([{ id: done, status: "ready", question: "What should I focus on?", kind: "ai" }]);
    expect(all.waiting.map((w) => w.id)).toEqual([waiting]);
    const paidOnly = (await (await get("/api/journal?filter=paid", p.cookie)).json()) as { items: { paid?: unknown }[] };
    expect(paidOnly.items).toHaveLength(1);
    expect(paidOnly.items[0]!.paid).toBeDefined();
  });
});

describe("reporting a problem", () => {
  it("takes one report per ready reading, and only from its owner", async () => {
    const p = await person();
    const other = await person();
    const id = await paid(p.uid, p.cookie);
    expect((await post(`/api/ask/${id}/problem`, { kind: "not_my_question" }, p.cookie)).status).toBe(409); // still writing
    await admin`update paid_reading set status = 'ready' where id = ${id}`;
    expect((await post(`/api/ask/${id}/problem`, { kind: "other", note: "x".repeat(501) }, p.cookie)).status).toBe(400);
    expect((await post(`/api/ask/${id}/problem`, { kind: "wrong_cards" }, other.cookie)).status).toBe(404);
    expect((await post(`/api/ask/${id}/problem`, { kind: "other", note: "It talks about money." }, p.cookie)).status).toBe(200);
    expect((await post(`/api/ask/${id}/problem`, { kind: "other" }, p.cookie)).status).toBe(409);
    const [r] = await admin<{ problem: { kind: string; note: string; at: string } }[]>`select problem from paid_reading where id = ${id}`;
    expect(r!.problem).toMatchObject({ kind: "other", note: "It talks about money." });
  });
});

describe("reader readings in the Journal and on Today", () => {
  it("lists a reader reading whose reader hasn't drawn yet, with its kind, and shows it on Today", async () => {
    const p = await member();
    const [r] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, paid_at)
      values (${p.uid}, 'reader', 'three', 'Will the move go well?', 'sgd', 3500, 'queued', 'live', 'Asia/Singapore', '2026-11-30', 'reader', now()) returning id`;
    const journal = (await (await get("/api/journal", p.cookie)).json()) as { waiting: { id: string; kind: string; status: string }[] };
    expect(journal.waiting).toEqual([expect.objectContaining({ id: r!.id, kind: "reader", status: "queued" })]);
    const today = (await (await get("/api/today", p.cookie)).json()) as { paid: { id: string; kind: string } | null };
    expect(today.paid).toMatchObject({ id: r!.id, kind: "reader" });
    await admin`update paid_reading set status = 'ready' where id = ${r!.id}`;
    expect(((await (await get("/api/journal", p.cookie)).json()) as { waiting: unknown[] }).waiting).toEqual([]);
  });
});

describe("deleting an account", () => {
  it("refuses to delete an account while a paid reading is in progress, and allows it once the reading is ready or refunded", async () => {
    const p = await member();
    const id = await paid(p.uid, p.cookie);
    const refused = await post("/api/account/delete", { password: PASSWORD, confirm: "DELETE" }, p.cookie);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ error: "paid_in_progress" });
    expect((await admin`select 1 from "user" where id = ${p.uid}`).length).toBe(1);
    await admin`update paid_reading set status = 'ready' where id = ${id}`;
    const ok = await post("/api/account/delete", { password: PASSWORD, confirm: "DELETE" }, p.cookie);
    expect(ok.status).toBe(200);
  });

  it("refuses while a reader reading is waiting for a reader", async () => {
    const p = await member();
    await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day)
      values (${p.uid}, 'reader', 'one', 'Q?', 'sgd', 2000, 'queued', 'live', 'Asia/Singapore', '2026-11-30')`;
    const refused = await post("/api/account/delete", { password: PASSWORD, confirm: "DELETE" }, p.cookie);
    expect(refused.status).toBe(409);
  });

  it("returns a deleting reader's requests to the queue before the account goes", async () => {
    const r = await member();
    await admin`insert into reader_role (user_id, granted_by) values (${r.uid}, ${r.uid})`;
    const asker = await person();
    const [q] = await admin<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id, hold_until, deadline_at)
      values (${asker.uid}, 'reader', 'one', 'Q?', 'sgd', 2000, 'claimed', 'live', 'Asia/Singapore', '2026-11-30', ${r.uid}, now() + interval '5 hours', now() + interval '20 hours') returning id`;
    const ok = await post("/api/account/delete", { password: PASSWORD, confirm: "DELETE" }, r.cookie);
    expect(ok.status).toBe(200);
    expect((await admin`select 1 from "user" where id = ${r.uid}`).length).toBe(0);
    const [after] = await admin<{ status: string; reader_id: string | null; hold_until: Date | null }[]>`select status, reader_id, hold_until from paid_reading where id = ${q!.id}`;
    expect(after).toEqual({ status: "queued", reader_id: null, hold_until: null });
  });
});
