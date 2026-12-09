import { readFileSync } from "node:fs";
import { runStep, type PipelineDeps } from "@astro/app-core/paid/pipeline";
import { readerSweep } from "@astro/app-core/paid/reader/sweep";
import type { StepMessage } from "@astro/app-core/paid/types";
import { resetAndMigrate } from "@astro/db/testing";
import { castChart, timing } from "@astro/ziwei/engine";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, freshIp, http, person } from "./helpers";
import { fakeAi, fakeQueue, fakeStripe, MASTER, paidEnv, PASS, readerWithProfile, seedPaidSetup, seedReaderSetup, stripeSignature } from "./paid-fixtures";

// Zi Wei Dou Shu Part D (spec 2026-12-09 §5.5, §10): approved Zi Wei readers, their queue, the Desk's ZW- number and
// birth details (held only, wiped on close), the 72-hour deadline, and the person's side.
const KEY = "0123456789abcdef".repeat(4);
const H = 3_600_000;
const golden = JSON.parse(readFileSync(new URL("../../../packages/ziwei/test/golden.json", import.meta.url), "utf8")) as { chart: Record<string, unknown> }[];
const chart = golden[0]!.chart;
const birth = { date: { calendar: "solar", date: "1992-08-16" }, time: { kind: "clock", minutes: 870 }, city: 1880252, calcAs: "female" };
const t = timing(castChart("1992-08-16", 7, "female"), "2026-12-10");
const sentTiming = { decade: t.decade, year: t.year };
const REPLY = { paragraphs: ["Your decade runs through Children with Tai Yin bright.", "Recognition sits with Zuo Fu: help arrives through teaching."], closing: "Who could you teach this year?" };

let queue = fakeQueue();
let stripe = fakeStripe();
const mails: { to: string; subject: string; text: string }[] = [];
const app = () => createApp({ db: () => http, fetch: stripe.fetch });
const env = () => paidEnv(queue, { ZIWEI_DATA_KEY: KEY });
const get = (path: string, cookie: string) => app().request(path, { headers: { cookie, "cf-ipcountry": "SG" } }, env());
const send = (method: string, path: string, cookie: string, body: unknown) =>
  app().request(path, { method, headers: { origin: env().APP_URL, "content-type": "application/json", cookie, "cf-ipcountry": "SG", "cf-connecting-ip": freshIp() }, body: JSON.stringify(body) }, env());
const put = (path: string, body: unknown, cookie: string) => send("PUT", path, cookie, body);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, value: unknown) => admin`insert into app_setting (key, value) values (${key}, ${JSON.stringify(value)}::jsonb) on conflict (key) do update set value = excluded.value`;
const row = async (id: string) =>
  (await admin<{ status: string; kind: string; chosen_reader_id: string | null; reader_id: string | null; paid_at: Date; deadline_at: Date; hold_until: Date | null; ziwei_birth: Uint8Array | null }[]>`
    select status, kind, chosen_reader_id, reader_id, paid_at, deadline_at, hold_until, ziwei_birth from paid_reading where id = ${id}`)[0]!;
const deps = (ai = fakeAi({ writer: [], checker_1: [], checker_2: [] })): PipelineDeps => ({
  db: http,
  fetch: ai.fetch,
  now: () => new Date(),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send: async (m) => void queue.sent.push(m),
  sendMany: async (ms) => void queue.sent.push(...ms),
  mail: async (m) => void mails.push({ to: m.to, subject: m.subject, text: m.text }),
  appUrl: "http://127.0.0.1:8791",
  stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: stripe.fetch }),
  ziweiKey: KEY
});
async function drain(ai: ReturnType<typeof fakeAi>) {
  for (let i = 0; i < 20 && queue.sent.length; i++) {
    const m = queue.sent.shift() as StepMessage;
    if (!m.step || m.step === "refund") continue;
    await runStep(deps(ai), m);
  }
}

/** An approved reader with accepted guidelines, checks unlocked, and (unless told otherwise) approved for Zi Wei. */
async function reader(name: string, ziwei = true) {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  await admin`update reader_profile set check_locked = false, reads_ziwei = ${ziwei}, ziwei_approved_at = ${ziwei ? new Date() : null} where user_id = ${r.uid}`;
  return r;
}

/** A person with a saved chart who buys a Zi Wei reader reading through checkout and the webhook. */
async function bought(scope: "decade" | "year" | "question", readerId: string | null, question = "") {
  const p = await person();
  await admin`update "user" set name = 'Mei Tan' where id = ${p.uid}`;
  expect((await put("/api/ziwei/me", { birth, chart }, p.cookie)).status).toBe(200);
  const res = await send("POST", "/api/ziwei/checkout", p.cookie, { scope, question, timing: sentTiming, kind: "reader", readerId });
  expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
  const [r] = await admin<{ id: string; stripe_session_id: string; amount_minor: number }[]>`select id, stripe_session_id, amount_minor from paid_reading where user_id = ${p.uid}`;
  const payload = JSON.stringify({ id: `evt_${r!.id}`, type: "checkout.session.completed", data: { object: { id: r!.stripe_session_id, payment_status: "paid", amount_total: r!.amount_minor, currency: "sgd", payment_intent: `pi_${r!.id}`, metadata: { reading_id: r!.id } } } });
  await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, env());
  return { ...p, id: r!.id };
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  queue = fakeQueue();
  stripe = fakeStripe();
  mails.length = 0;
  await admin`delete from paid_reading`;
  await seedPaidSetup();
  await seedReaderSetup();
  for (const [scope, amount] of [["decade", 6800], ["year", 5200], ["question", 3800]] as const)
    await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('ziwei_reader', ${scope}, 'sgd', 'live', ${amount}, ${`price_zwr_${scope}`}) on conflict do nothing`;
  await setting("ziwei_enabled", true);
  await setting("ziwei_reader_on_sale", true);
});
afterAll(closeAll);

describe("Reads Zi Wei on the Desk", () => {
  it("asks for approval when turned on, and drops the approval when turned off", async () => {
    const r = await readerWithProfile(person);
    await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: false, ziweiApproved: false });
    expect((await put("/api/desk/ziwei", { on: true }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: true, ziweiApproved: false });
    await admin`update reader_profile set ziwei_approved_at = now(), ziwei_approved_by = ${r.uid} where user_id = ${r.uid}`;
    expect((await json(await get("/api/desk", r.cookie))).profile.ziweiApproved).toBe(true);
    // Turning it on again doesn't touch an approval; turning it off removes it.
    expect((await put("/api/desk/ziwei", { on: true }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile.ziweiApproved).toBe(true);
    expect((await put("/api/desk/ziwei", { on: false }, r.cookie)).status).toBe(200);
    expect((await json(await get("/api/desk", r.cookie))).profile).toMatchObject({ readsZiwei: false, ziweiApproved: false });
    const someone = await person();
    expect((await put("/api/desk/ziwei", { on: true }, someone.cookie)).status).toBe(404);
    expect((await put("/api/desk/ziwei", { on: "yes" }, r.cookie)).status).toBe(400);
  });
});

describe("Zi Wei reader readings", () => {
  it("lists only approved Zi Wei readers, and refuses a reader who isn't one", async () => {
    const luna = await reader("Luna");
    const nova = await reader("Nova", false);
    const p = await person();
    expect((await json(await get("/api/ziwei/ask", p.cookie))).reader.state).toBe("no_chart");
    expect((await put("/api/ziwei/me", { birth, chart }, p.cookie)).status).toBe(200);
    const ask = await json(await get("/api/ziwei/ask", p.cookie));
    expect(ask.reader).toMatchObject({ state: "open", deadlineHours: 72, prices: { decade: 6800, year: 5200, question: 3800 } });
    expect(ask.reader.readers.map((r: { id: string }) => r.id)).toEqual([luna.uid]);
    const res = await send("POST", "/api/ziwei/checkout", p.cookie, { scope: "year", question: "", timing: sentTiming, kind: "reader", readerId: nova.uid });
    expect(res.status).toBe(409);
    expect((await json(res)).error).toBe("reader_gone");
    // Off sale: paused, with nobody listed.
    await setting("ziwei_reader_on_sale", false);
    expect((await json(await get("/api/ziwei/ask", p.cookie))).reader).toMatchObject({ state: "paused", readers: [] });
  });

  it("queues for approved Zi Wei readers only, shows a number not a name, and the birth details only to the holder", async () => {
    const luna = await reader("Luna");
    const nova = await reader("Nova", false);
    const p = await bought("decade", null);
    const r = await row(p.id);
    expect(r).toMatchObject({ status: "queued", kind: "reader", chosen_reader_id: null });
    // Its own deadline: 72 hours from payment.
    expect(Math.round((r.deadline_at.getTime() - r.paid_at.getTime()) / H)).toBe(72);
    expect(Buffer.from(r.ziwei_birth!).toString("latin1")).not.toContain("1992");

    const number = `ZW-${p.id.replace(/-/g, "").slice(0, 4).toUpperCase()}`;
    expect((await json(await get("/api/desk", nova.cookie))).lists.queue).toEqual([]);
    expect((await send("POST", `/api/desk/${p.id}/claim`, nova.cookie, {})).status).toBe(409);
    const queued = (await json(await get("/api/desk", luna.cookie))).lists.queue;
    expect(queued).toEqual([expect.objectContaining({ id: p.id, firstName: "", spread: null, ziwei: { number, scope: "decade" } })]);

    expect((await send("POST", `/api/desk/${p.id}/claim`, luna.cookie, {})).status).toBe(200);
    const view = await json(await get(`/api/desk/${p.id}`, luna.cookie));
    expect(view).toMatchObject({ status: "claimed", firstName: "", spread: null, cards: [], ziwei: { number, scope: "decade", birth, asOf: expect.any(String) } });
    expect(view.ziwei.chart.lifeBranch).toBe(chart.lifeBranch);
    expect(JSON.stringify(view)).not.toContain("Mei");
    // Another reader: nothing.
    expect((await get(`/api/desk/${p.id}`, nova.cookie)).status).toBe(404);
  });

  it("offers a chosen reader the request by number, screens the reply against the chart, then the follow-up, and wipes the birth details when it closes", async () => {
    const luna = await reader("Luna");
    const p = await bought("question", luna.uid, "Is next year a good time to change jobs?");
    expect(await row(p.id)).toMatchObject({ status: "offered", chosen_reader_id: luna.uid });
    const [offer] = await admin<{ subject: string; text: string }[]>`select subject, text from mail_outbox where "to" = ${`${luna.uid}@example.com`} order by created_at desc limit 1`;
    expect(offer!.subject + offer!.text).toContain("ZW-");
    expect(offer!.text).toContain("Zi Wei Dou Shu");
    expect(offer!.text).not.toContain("Mei");
    // On an offer the reader sees the chart, not the birth details.
    expect((await json(await get(`/api/desk/${p.id}`, luna.cookie))).ziwei.birth).toBeNull();
    expect((await send("POST", `/api/desk/${p.id}/accept`, luna.cookie, {})).status).toBe(200);
    expect((await json(await get(`/api/desk/${p.id}`, luna.cookie))).ziwei.birth).toEqual(birth);

    // Seven paragraphs of room, like an AI Zi Wei reading; checked with AI on request.
    expect((await send("POST", `/api/desk/${p.id}/send`, luna.cookie, { ...REPLY, check: true })).status).toBe(200);
    const ai = fakeAi({ writer: [], checker_1: [{ text: PASS }], checker_2: [{ text: PASS }] });
    await drain(ai);
    expect((await row(p.id)).status).toBe("ready");
    const prompts = ai.bodies.map((b) => b.body).join("\n");
    expect(prompts).toContain("Zi Wei Dou Shu");
    expect(prompts).toContain("Is next year a good time to change jobs?");
    for (const secret of ["1992-08-16", "Singapore", "14:30", "Mei"]) expect(prompts).not.toContain(secret);
    expect(mails.at(-1)!.text).toContain(`/chart/reading/${p.id}`);

    const view = await json(await get(`/api/ziwei/reading/${p.id}`, p.cookie));
    expect(view).toMatchObject({ status: "ready", kind: "reader", readerName: "Luna", reply: REPLY, followUp: { question: null, answer: null } });
    // Still kept while the follow-up can be asked.
    await readerSweep({ db: http, sendMany: async () => {}, mail: async () => {}, appUrl: "" }, new Date(), 50);
    expect((await row(p.id)).ziwei_birth).not.toBeNull();

    expect((await send("POST", `/api/ask/${p.id}/follow-up`, p.cookie, { question: "Which month should I start?" })).status).toBe(200);
    const fu = await row(p.id);
    expect(fu.status).toBe("follow_up");
    expect(Math.round((fu.hold_until!.getTime() - Date.now()) / H)).toBe(72);
    expect((await json(await get(`/api/desk/${p.id}`, luna.cookie))).ziwei.birth).toEqual(birth);
    expect((await send("POST", `/api/desk/${p.id}/follow-up`, luna.cookie, { answer: "Start when the month's Abundance reaches Career.", check: false })).status).toBe(200);
    expect((await json(await get(`/api/ziwei/reading/${p.id}`, p.cookie))).followUp.answer).toContain("Abundance");

    // Closed: the next sweep wipes the birth details; the chart stays.
    const out = await readerSweep({ db: http, sendMany: async () => {}, mail: async () => {}, appUrl: "" }, new Date(), 50);
    expect(out.birthsWiped).toBe(1);
    expect((await row(p.id)).ziwei_birth).toBeNull();
    expect((await admin`select 1 from paid_reading where id = ${p.id} and ziwei_sealed is not null`).length).toBe(1);
  });

  it("keeps a request with its reader after the approval is removed, but no new Zi Wei request reaches them", async () => {
    const luna = await reader("Luna");
    const first = await bought("year", null);
    expect((await send("POST", `/api/desk/${first.id}/claim`, luna.cookie, {})).status).toBe(200);
    await reader("Sol"); // someone else still reads Zi Wei, so it stays on sale
    await admin`update reader_profile set ziwei_approved_at = null where user_id = ${luna.uid}`;
    expect((await get(`/api/desk/${first.id}`, luna.cookie)).status).toBe(200);
    const second = await bought("year", null);
    expect((await json(await get("/api/desk", luna.cookie))).lists.queue.map((q: { id: string }) => q.id)).not.toContain(second.id);
    expect((await send("POST", `/api/desk/${second.id}/claim`, luna.cookie, {})).status).toBe(409);
  });
});
