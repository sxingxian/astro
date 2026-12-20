import { ORACLE_IDS } from "@astro/cards";
import type { PaidView } from "@astro/app-core/paid/checkout";
import { drawnGuidance } from "@astro/app-core/paid/cards";
import type { PipelineDeps } from "@astro/app-core/paid/pipeline";
import { accept, claim, deskLists, deskRequest } from "@astro/app-core/paid/reader/desk";
import { readerRecordOwnDeck } from "@astro/app-core/paid/reader/draw";
import { sendReply, setGuidanceRole } from "@astro/app-core/paid/reader/reply";
import { sweep } from "@astro/app-core/paid/sweep";
import { majors, minors } from "@astro/cards";
import { resetAndMigrate } from "@astro/db/testing";
import { verifyCommitment } from "@astro/draw";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, MASTER, paidEnv, readerWithProfile, seedPaidSetup, seedReaderSetup, steps, stripeSignature } from "./paid-fixtures";

/** Guidance cards on paid readings (spec 2026-12-09 §6.4, §10; Part B). */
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
const json = async <T,>(r: Response) => ((await r.json()) as T);
const ask = (cookie: string, body: Record<string, unknown>) => call("/api/ask", { method: "POST", body: { question: "Where is my career going?", spread: "three", ...body }, cookie });
const errorOf = async (r: Response) => `${r.status} ${(await json<{ error?: string }>(r)).error ?? ""}`.trim();

/** Checks out through the API and pays through the webhook; returns the reading's id. */
async function buy(cookie: string, body: Record<string, unknown>) {
  const res = await ask(cookie, body);
  expect(res.status).toBe(200);
  const session = stripe.sessionId(stripe.calls.filter((c) => c.path === "/v1/checkout/sessions").length);
  const [r] = await admin<{ id: string; amount_minor: number }[]>`select id, amount_minor from paid_reading where stripe_session_id = ${session}`;
  const payload = JSON.stringify({ id: `evt_${r!.id}`, type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", amount_total: r!.amount_minor, currency: "sgd", payment_intent: `pi_${r!.id.slice(0, 8)}`, metadata: { reading_id: r!.id } } } });
  const paid = await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
  expect(paid.status).toBe(200);
  return r!.id;
}
const view = async (cookie: string, id: string) => json<PaidView>(await call(`/api/ask/${id}`, { cookie }));
const pickTarot = (cookie: string, id: string, stage: string, positions: number[]) => call(`/api/ask/${id}/pick`, { method: "POST", body: { stage, positions }, cookie });
const pickGuidance = (cookie: string, id: string, position: number) => call(`/api/ask/${id}/guidance`, { method: "POST", body: { position }, cookie });
const row = async (id: string) => (await admin<{ status: string; draw_session_id: string | null; refund_reason: string | null }[]>`select status, draw_session_id, refund_reason from paid_reading where id = ${id}`)[0]!;
const card = async (id: string) =>
  (await admin<{ role: string | null; order: string[]; salt: string; fingerprint: string; pick: number | null; advice_pick: number | null; auto_picked: boolean }[]>`select role, "order", salt, fingerprint, pick, advice_pick, auto_picked from guidance_card where paid_reading_id = ${id}`)[0];
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string }) => `${e.status ?? ""} ${e.code ?? ""}`.trim());
const guidanceOn = (on = true) => admin`insert into app_setting (key, value) values ('guidance_cards', ${JSON.stringify(on)}::jsonb) on conflict (key) do update set value = excluded.value`;

async function reader(name = "Mei", oracle = true) {
  const r = await readerWithProfile(person, { name });
  await admin`insert into guideline_acceptance (user_id, version) values (${r.uid}, 0)`;
  await admin`update reader_profile set reads_oracle = ${oracle}, check_locked = false where user_id = ${r.uid}`;
  return r;
}
const deps = (): PipelineDeps => ({
  db: http,
  fetch,
  now: () => new Date(now),
  masterKey: MASTER,
  gatewayUrl: "http://127.0.0.1:8799/gateway",
  send: async (m) => void queue.sent.push(m),
  sendMany: async (ms) => void queue.sent.push(...ms),
  mail: async () => undefined,
  appUrl: env.APP_URL,
  stripeFor: () => ({ key: "rk_live_local", apiUrl: "http://127.0.0.1:8798", fetch: stripe.fetch })
});
const notify = { mail: async () => undefined, appUrl: env.APP_URL };

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
beforeEach(async () => {
  stripe = fakeStripe();
  queue = fakeQueue();
  now = Date.now();
  await seedPaidSetup();
  await seedReaderSetup();
  await admin`update reader_profile set taking_requests = false`;
  await guidanceOn();
});
afterAll(closeAll);

describe("Ask and checkout", () => {
  it("tells Ask whether guidance cards are offered, the remembered choice, and which readers read oracle cards", async () => {
    const p = await person();
    const mei = await reader("Mei");
    const dan = await reader("Daniel", false);
    const o = await json<{ guidance: unknown; readers: { id: string; readsOracle: boolean }[] }>(await call("/api/ask/options?kind=reader", { cookie: p.cookie }));
    expect(o.guidance).toEqual({ offered: true, remembered: "none" });
    expect(o.readers.find((r) => r.id === mei.uid)?.readsOracle).toBe(true);
    expect(o.readers.find((r) => r.id === dan.uid)?.readsOracle).toBe(false);
  });

  it("refuses a guidance card that breaks the rules, and never changes it silently", async () => {
    const p = await person();
    const dan = await reader("Daniel", false);
    const mei = await reader("Mei");
    expect(await errorOf(await ask(p.cookie, { guidance: { role: null } }))).toBe("422 guidance_role");
    expect(await errorOf(await ask(p.cookie, { guidance: { role: "sideways" } }))).toBe("400 invalid_input");
    expect(await errorOf(await ask(p.cookie, { kind: "reader", readerId: mei.uid, guidance: { role: "theme" } }))).toBe("422 guidance_role");
    expect(await errorOf(await ask(p.cookie, { kind: "reader", guidance: { role: null } }))).toBe("422 guidance_reader");
    expect(await errorOf(await ask(p.cookie, { kind: "reader", readerId: dan.uid, guidance: { role: null } }))).toBe("422 guidance_reader");
    await guidanceOn(false);
    expect(await errorOf(await ask(p.cookie, { guidance: { role: "advice" } }))).toBe("422 guidance_off");
    expect((await admin`select 1 from guidance_card`).length).toBe(0);
  });

  it("seals a fresh 52-card shuffle at checkout, remembers the choice, and won't reuse a checkout without it", async () => {
    const p = await person();
    expect((await ask(p.cookie, { guidance: { role: "theme" } })).status).toBe(200);
    const [r] = await admin<{ id: string }[]>`select id from paid_reading where user_id = ${p.uid}`;
    const g = (await card(r!.id))!;
    expect(g.role).toBe("theme");
    expect([...g.order].sort()).toEqual([...ORACLE_IDS].sort());
    expect(await verifyCommitment(g.order, g.order.map(() => "upright" as const), g.salt, g.fingerprint)).toBe(true);
    expect((await admin<{ paid_guidance: string }[]>`select paid_guidance from "user" where id = ${p.uid}`)[0]!.paid_guidance).toBe("theme");
    // The same question without the card is a new checkout (the first is closed), and "none" is remembered.
    expect((await ask(p.cookie, {})).status).toBe(200);
    expect(stripe.calls.filter((c) => c.path === "/v1/checkout/sessions").length).toBe(2);
    expect((await admin<{ paid_guidance: string }[]>`select paid_guidance from "user" where id = ${p.uid}`)[0]!.paid_guidance).toBe("none");
  });
});

describe("AI readings", () => {
  it("Theme: the card comes before the tarot, and writing waits for both", async () => {
    const p = await person();
    const id = await buy(p.cookie, { guidance: { role: "theme" } });
    expect((await row(id)).status).toBe("picking");
    expect(await errorOf(await pickTarot(p.cookie, id, "majors", [0, 1, 2]))).toBe("409 wrong_stage");
    const before = await view(p.cookie, id);
    expect(before.guidance).toMatchObject({ role: "theme", picked: false, card: null, reveal: null, size: 52 });
    const res = await pickGuidance(p.cookie, id, 7);
    expect(res.status).toBe(200);
    const g = (await card(id))!;
    expect((await json<{ card: { id: string } }>(res)).card.id).toBe(g.order[7]);
    expect(await errorOf(await pickGuidance(p.cookie, id, 8))).toBe("409 stage_done");
    expect((await pickTarot(p.cookie, id, "majors", [0, 1, 2])).status).toBe(200);
    expect((await pickTarot(p.cookie, id, "minors", [0, 1, 2])).status).toBe(200);
    expect((await row(id)).status).toBe("writing");
    expect(steps(queue.sent)).toContainEqual({ readingId: id, step: "write", tries: 0 });
    // The writer gets the card with its role.
    expect(await drawnGuidance(http, id, null)).toMatchObject({ role: "theme", name: expect.any(String), meaning: expect.any(String) });
  });

  it("Advice: the card comes after the tarot, and only its owner can draw it", async () => {
    const p = await person();
    const other = await person();
    const id = await buy(p.cookie, { spread: "one", guidance: { role: "advice" } });
    expect(await errorOf(await pickGuidance(p.cookie, id, 3))).toBe("409 wrong_stage");
    expect((await pickTarot(p.cookie, id, "single", [4])).status).toBe(200);
    expect((await row(id)).status).toBe("picking");
    expect(steps(queue.sent)).toEqual([]);
    expect(await errorOf(await pickGuidance(other.cookie, id, 3))).toBe("404 not_found");
    expect((await pickGuidance(p.cookie, id, 3)).status).toBe(200);
    expect((await row(id)).status).toBe("writing");
  });
});

describe("Both (spec 2026-12-20 §6)", () => {
  it("refuses Both where it can't be: a tarot-only reader, or no guidance cards", async () => {
    const p = await person();
    const ann = await reader("Ann", false);
    expect(await errorOf(await ask(p.cookie, { kind: "reader", readerId: ann.uid, pickedBy: "reader", guidance: { role: "both" } }))).toBe("422 guidance_reader");
    await guidanceOn(false);
    expect(await errorOf(await ask((await person()).cookie, { guidance: { role: "both" } }))).toBe("422 guidance_off");
  });

  it("AI: Theme before the tarot, Advice after, and writing waits for the second; the writer gets both", async () => {
    const p = await person();
    const id = await buy(p.cookie, { spread: "one", guidance: { role: "both" } });
    expect((await view(p.cookie, id)).guidance).toMatchObject({ role: "theme", picked: false, then: { role: "advice", picked: false } });
    expect(await errorOf(await pickTarot(p.cookie, id, "single", [4]))).toBe("409 wrong_stage");
    expect((await json<{ card: { role: string } }>(await pickGuidance(p.cookie, id, 2))).card.role).toBe("theme");
    expect(await errorOf(await pickGuidance(p.cookie, id, 5))).toBe("409 wrong_stage");
    expect((await pickTarot(p.cookie, id, "single", [4])).status).toBe(200);
    expect((await row(id)).status).toBe("picking");
    // The Theme pick repeated is a retry; it doesn't move the reading on.
    expect((await json<{ card: { role: string } }>(await pickGuidance(p.cookie, id, 2))).card.role).toBe("theme");
    expect((await row(id)).status).toBe("picking");
    expect((await json<{ card: { role: string } }>(await pickGuidance(p.cookie, id, 5))).card.role).toBe("advice");
    expect((await row(id)).status).toBe("writing");
    expect(await drawnGuidance(http, id, null)).toMatchObject({ role: "theme", then: { role: "advice", name: expect.any(String) } });
    expect((await admin<{ paid_guidance: string }[]>`select paid_guidance from "user" where id = ${p.uid}`)[0]!.paid_guidance).toBe("both");
  });

  it("reader, two cards: the person draws both, the reader can't change their roles, and the sweep draws a missing one", async () => {
    const p = await person();
    const mei = await reader();
    const id = await buy(p.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "reader", guidance: { role: "both" } });
    expect((await card(id))!.role).toBe("both");
    expect((await pickGuidance(p.cookie, id, 0)).status).toBe(200);
    expect((await row(id)).status).toBe("picking");
    expect((await pickGuidance(p.cookie, id, 1)).status).toBe(200);
    expect((await row(id)).status).toBe("offered");
    // Two cards: Astro sets the roles, so the reader's switch leaves them alone.
    await accept(http, mei.uid, id, new Date(now));
    expect(await code(setGuidanceRole(http, mei.uid, id, "advice", new Date(now)))).toBe("409 not_held");
    expect((await deskRequest(http, mei.uid, id)).guidance).toMatchObject({ role: "both", cardId: expect.any(String), adviceCardId: expect.any(String) });

    const q = await person();
    const left = await buy(q.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "reader", guidance: { role: "both" } });
    expect((await pickGuidance(q.cookie, left, 3)).status).toBe(200);
    expect((await sweep(deps(), new Date(now + 25 * H))).autoPicked).toBe(1);
    const g = (await card(left))!;
    expect(g).toMatchObject({ pick: 3, auto_picked: true });
    expect(g.advice_pick).not.toBeNull();
    expect(g.advice_pick).not.toBe(3);
    expect((await row(left)).status).toBe("offered");
  });

});

describe("real readers", () => {
  it("reader picks: the person draws the card straight after paying, then it goes to the chosen reader", async () => {
    const p = await person();
    const mei = await reader();
    const id = await buy(p.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "reader", guidance: { role: null } });
    expect(await row(id)).toMatchObject({ status: "picking", draw_session_id: null });
    expect((await view(p.cookie, id)).guidance).toMatchObject({ role: null, picked: false });
    expect((await pickGuidance(p.cookie, id, 0)).status).toBe(200);
    expect((await row(id)).status).toBe("offered");
    expect((await card(id))!.role).toBeNull();
  });

  it("refunds at once if the chosen reader stopped reading oracle cards before payment", async () => {
    const p = await person();
    const mei = await reader();
    const res = await ask(p.cookie, { kind: "reader", readerId: mei.uid, guidance: { role: null } });
    expect(res.status).toBe(200);
    await admin`update reader_profile set reads_oracle = false where user_id = ${mei.uid}`;
    const session = stripe.sessionId(1);
    const [r] = await admin<{ id: string }[]>`select id from paid_reading where stripe_session_id = ${session}`;
    const payload = JSON.stringify({ id: "evt_x", type: "checkout.session.completed", data: { object: { id: session, payment_status: "paid", amount_total: 3500, currency: "sgd", payment_intent: "pi_x", metadata: { reading_id: r!.id } } } });
    await app().request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload) }, body: payload }, paidEnv(queue));
    expect(await row(r!.id)).toMatchObject({ status: "refunding", refund_reason: "oracle_off" });
    expect(steps(queue.sent)).toContainEqual({ readingId: r!.id, step: "refund", tries: 0 });
  });

  it("reaches only readers who read oracle cards: routing, the open queue and claims", async () => {
    const p = await person();
    const mei = await reader("Mei");
    const dan = await reader("Daniel", false);
    const id = await buy(p.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "person", guidance: { role: null } });
    await pickTarot(p.cookie, id, "majors", [0, 1, 2]);
    await pickTarot(p.cookie, id, "minors", [0, 1, 2]);
    expect((await row(id)).status).toBe("picking"); // waits for the guidance card, drawn last
    await pickGuidance(p.cookie, id, 1);
    expect((await row(id)).status).toBe("offered");
    // Mei turns the setting off but keeps what was offered to her; it isn't sent to anyone else meanwhile.
    await admin`update reader_profile set reads_oracle = false where user_id = ${mei.uid}`;
    expect((await deskLists(http, mei.uid, new Date(now))).offered.map((o) => o.id)).toEqual([id]);
    await admin`update paid_reading set status = 'queued', offer_until = null where id = ${id}`;
    expect((await deskLists(http, dan.uid, new Date(now))).queue.map((q) => q.id)).not.toContain(id);
    expect(await code(claim(http, dan.uid, id, new Date(now)))).toBe("409 taken");
    const sol = await reader("Sol");
    const q = (await deskLists(http, sol.uid, new Date(now))).queue.find((x) => x.id === id);
    expect(q?.guidance).toBe(true);
    await claim(http, sol.uid, id, new Date(now));
    expect((await row(id)).status).toBe("claimed");
  });

  it("only the holding reader sets the role, Send waits for it, and it's fixed at delivery", async () => {
    const p = await person();
    const mei = await reader("Mei");
    const nova = await reader("Nova");
    const id = await buy(p.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "reader", guidance: { role: null } });
    await pickGuidance(p.cookie, id, 2);
    await accept(http, mei.uid, id, new Date(now));
    const ids = [majors[17]!.id, minors[37]!.id, majors[1]!.id, minors[2]!.id, majors[7]!.id, minors[20]!.id];
    await readerRecordOwnDeck(http, mei.uid, id, { positions: ids.map((c) => ({ card: c, reversed: false })) }, new Date(now));
    const desk = await deskRequest(http, mei.uid, id);
    expect(desk.guidance).toEqual({ cardId: (await card(id))!.order[2], role: null });
    const reply = { paragraphs: ["One.", "Two.", "Three.", "The guidance card: go slowly."], closing: "What can wait?" };
    const sendDeps = { db: http, send: async () => undefined, notify };
    expect(await code(sendReply(sendDeps, mei.uid, id, { reply, check: false }, new Date(now)))).toBe("422 guidance_role");
    expect(await code(setGuidanceRole(http, nova.uid, id, "advice", new Date(now)))).toBe("409 not_held");
    await setGuidanceRole(http, mei.uid, id, "theme", new Date(now));
    await setGuidanceRole(http, mei.uid, id, "advice", new Date(now));
    // The person doesn't see the reader's choice before delivery.
    expect((await view(p.cookie, id)).guidance?.role).toBeNull();
    expect(await sendReply(sendDeps, mei.uid, id, { reply, check: false }, new Date(now))).toBe("ready");
    expect((await view(p.cookie, id)).guidance?.role).toBe("advice");
    expect(await code(setGuidanceRole(http, mei.uid, id, "theme", new Date(now)))).toBe("409 not_held");
    expect((await card(id))!.role).toBe("advice");
  });

  it("draws a reader-picked request's card at random after 24 hours, says so, and sends it on", async () => {
    const p = await person();
    const mei = await reader();
    const id = await buy(p.cookie, { kind: "reader", readerId: mei.uid, pickedBy: "reader", guidance: { role: null } });
    await sweep(deps(), new Date(now + 23 * H));
    expect((await row(id)).status).toBe("picking");
    const out = await sweep(deps(), new Date(now + 25 * H));
    expect(out.autoPicked).toBe(1);
    expect((await row(id)).status).toBe("offered");
    expect((await card(id))!).toMatchObject({ auto_picked: true, pick: expect.any(Number) });
    expect((await view(p.cookie, id)).guidance?.drawnForYou).toBe(true);
  });
});
