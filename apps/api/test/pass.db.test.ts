import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, freshIp, http, person } from "./helpers";
import { fakeQueue, fakeStripe, paidEnv, stripeSignature } from "./paid-fixtures";

// Numbers Part B1: the Daily pass. It opens the full Numbers view only once Stripe says it's paid, and the server
// checks it on every call.
let clock = Date.parse("2026-12-09T08:00:00Z"); // 16:00 on 9 Dec in Singapore
let paidSessions = new Set<string>();
const stripe = fakeStripe({
  "GET /v1/checkout/sessions/": (_b, path) => {
    const id = path.split("/")[4]!;
    return { json: { id, url: `http://127.0.0.1:8798/pay/${id}`, payment_status: paidSessions.has(id) ? "paid" : "unpaid", amount_total: 1200, currency: "sgd", payment_intent: `pi_${id}` } };
  }
});
const app = createApp({ db: () => http, fetch: stripe.fetch, now: () => clock });
const e = paidEnv(fakeQueue(), { NUMBERS_DATA_KEY: "fedcba9876543210".repeat(4), NUMBERS_SEED_KEY: "numbers-test-seed-0123456789abcdef" });
const call = (method: string, path: string, cookie: string, body?: unknown) =>
  app.request(path, { method, headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), "cf-ipcountry": "SG", cookie }, body: body === undefined ? undefined : JSON.stringify(body) }, e);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const setting = (key: string, value: unknown) => admin`insert into app_setting (key, value) values (${key}, ${JSON.stringify(value)}::jsonb) on conflict (key) do update set value = excluded.value`;
const webhook = async (type: string, object: Record<string, unknown>) => {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, type, livemode: true, data: { object } });
  return app.request("/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": await stripeSignature(payload, Math.floor(clock / 1000)) }, body: payload }, e);
};
const passRow = async (uid: string) => (await admin<{ id: string; status: string; starts_on: string | null; ends_on: string | null; stripe_session_id: string }[]>`select id, status, starts_on::text, ends_on::text, stripe_session_id from daily_pass where user_id = ${uid} order by created_at desc, ends_on desc nulls first limit 1`)[0]!;

/** A signed-in person with Numbers details saved. */
async function withProfile() {
  const p = await person();
  expect((await call("PUT", "/api/numbers/me", p.cookie, { birth: "1990-05-14", calculateAs: "male", expression: null, sounds: true, understood: true })).status).toBe(200);
  return p;
}

/** Buys a pass through checkout and a paid webhook; returns the row. */
async function buy(uid: string, cookie: string, days: 14 | 30, amount = days === 14 ? 1200 : 2200) {
  const out = await json(await call("POST", "/api/pass/checkout", cookie, { days }));
  expect(out.outcome).toBe("checkout");
  const r = await passRow(uid);
  expect((await webhook("checkout.session.completed", { id: r.stripe_session_id, payment_status: "paid", amount_total: amount, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { pass_id: r.id } })).status).toBe(200);
  return passRow(uid);
}

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await setting("numbers_enabled", true);
  await setting("stripe_mode", "live");
  for (const [spread, sgd, usd] of [["d14", 1200, 900], ["d30", 2200, 1600]] as const)
    await admin`insert into price (product, spread, currency, mode, amount_minor, stripe_price_id) values ('daily_pass', ${spread}, 'sgd', 'live', ${sgd}, ${`price_sgd_${spread}`}), ('daily_pass', ${spread}, 'usd', 'live', ${usd}, ${`price_usd_${spread}`})`;
});
afterAll(closeAll);

describe("Daily pass", () => {
  it("offers both lengths in the person's currency and keeps the lists shut without a pass", async () => {
    const p = await withProfile();
    expect(await json(await call("GET", "/api/pass", p.cookie))).toEqual({ active: null, currency: "sgd", prices: { 14: 1200, 30: 2200 }, state: "open" });
    const full = await call("GET", "/api/numbers/today/full", p.cookie);
    expect(full.status).toBe(402);
    expect(full.headers.get("cache-control")).toBe("no-store");
  });

  it("opens a checkout named only by pass_id, reuses it, and opens nothing until Stripe says paid", async () => {
    const p = await withProfile();
    const a = await json(await call("POST", "/api/pass/checkout", p.cookie, { days: 14 }));
    const b = await json(await call("POST", "/api/pass/checkout", p.cookie, { days: 14 }));
    expect(b.url).toBe(a.url);
    const made = stripe.calls.filter((c) => c.method === "POST" && c.path === "/v1/checkout/sessions").at(-1)!;
    expect(made.body.get("metadata[pass_id]")).toBe((await passRow(p.uid)).id);
    expect(made.body.get("client_reference_id")).toBeNull();
    expect(made.body.get("line_items[0][price]")).toBe("price_sgd_d14");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 7 })).status).toBe(400);
  });

  it("starts today once paid, opens the full view, and a repeat event changes nothing", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14);
    expect(r).toMatchObject({ status: "paid", starts_on: "2026-12-09", ends_on: "2026-12-22" });
    const full = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    expect(full.pass).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
    expect(full.fourDigit).toHaveLength(5);
    expect(full.sets).toHaveLength(5);
    expect(full.week).toHaveLength(7);
    // Stripe sends the same completion again (a new event id): nothing moves.
    await webhook("checkout.session.completed", { id: r.stripe_session_id, payment_status: "paid", amount_total: 1200, currency: "sgd", payment_intent: `pi_${r.id}`, metadata: { pass_id: r.id } });
    expect(await passRow(p.uid)).toEqual(r);
    // A second pass while one runs starts the day after it ends.
    const r2 = await buy(p.uid, p.cookie, 30);
    expect(r2).toMatchObject({ starts_on: "2026-12-23", ends_on: "2027-01-21" });
    expect((await json(await call("GET", "/api/pass", p.cookie))).active).toEqual({ endsOn: "2027-01-21", daysLeft: 44 });
    // Download my data lists both, without Stripe's ids.
    const exported = await json(await app.request("/api/export?part=passes", { headers: { cookie: p.cookie, "sec-fetch-site": "same-origin" } }, e));
    expect(exported.rows.map((x: { days: number; endsOn: string }) => [x.days, x.endsOn])).toEqual([[14, "2026-12-22"], [30, "2027-01-21"]]);
    expect(JSON.stringify(exported)).not.toContain("cs_");
  });

  it("refunds a wrong amount at once and never opens it", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14, 1);
    expect(r.status).toBe("refunding");
    expect(stripe.calls.some((c) => c.path === "/v1/refunds" && c.body.get("payment_intent") === `pi_${r.id}`)).toBe(true);
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
  });

  it("ends on a full refund in Stripe, not on a partial one", async () => {
    const p = await withProfile();
    const r = await buy(p.uid, p.cookie, 14);
    await webhook("charge.refunded", { payment_intent: `pi_${r.id}`, refunded: false, refunds: { data: [{ id: "re_part" }] } });
    expect((await passRow(p.uid)).status).toBe("paid");
    await webhook("charge.refunded", { payment_intent: `pi_${r.id}`, refunded: true, refunds: { data: [{ id: "re_full" }] } });
    expect((await passRow(p.uid)).status).toBe("refunded");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
  });

  it("asks Stripe directly when the person comes back before the webhook", async () => {
    const p = await withProfile();
    await call("POST", "/api/pass/checkout", p.cookie, { days: 14 });
    const r = await passRow(p.uid);
    paidSessions = new Set([r.stripe_session_id]);
    expect((await json(await call("GET", "/api/pass?back=1", p.cookie))).active).toEqual({ endsOn: "2026-12-22", daysLeft: 14 });
  });

  it("ends after its last day in the person's time zone", async () => {
    const p = await withProfile();
    await buy(p.uid, p.cookie, 14);
    const at = clock;
    clock = Date.parse("2026-12-22T15:59:00Z"); // 23:59 on 22 Dec in Singapore
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(200);
    clock = Date.parse("2026-12-22T16:00:00Z");
    expect((await call("GET", "/api/numbers/today/full", p.cookie)).status).toBe(402);
    clock = at;
  });

  it("needs a confirmed email, since Stripe sends the receipt there", async () => {
    const p = await withProfile();
    await admin`update "user" set email_verified = false where id = ${p.uid}`;
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(403);
  });

  it("sells only to staff in test mode, and nothing while Numbers is off", async () => {
    const p = await withProfile();
    await setting("stripe_mode", "test");
    expect((await json(await call("GET", "/api/pass", p.cookie))).state).toBe("paused");
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(409);
    await setting("stripe_mode", "live");
    await setting("numbers_enabled", false);
    expect((await call("GET", "/api/pass", p.cookie)).status).toBe(404);
    expect((await call("POST", "/api/pass/checkout", p.cookie, { days: 14 })).status).toBe(404);
    await setting("numbers_enabled", true);
  });
});

describe("Numbers with a pass: stored days, history and numbers for the date", () => {
  it("keeps the day's numbers sealed, reads them back, and shows them in history", async () => {
    const p = await withProfile();
    await buy(p.uid, p.cookie, 30);
    const first = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    const [row] = await admin<{ sealed: Uint8Array; algo_version: string }[]>`select sealed, algo_version from number_day where user_id = ${p.uid} and local_date = '2026-12-09'`;
    expect(row!.algo_version).toBe("v1.w0");
    const raw = Buffer.from(row!.sealed).toString("latin1");
    expect(raw).not.toContain(first.fourDigit[0].value);
    expect(raw).not.toContain("lifePath");
    // Read back, not worked out again: a tampered row would fail to open.
    expect(await json(await call("GET", "/api/numbers/today/full", p.cookie))).toEqual(first);

    const at = clock;
    clock += 86_400_000;
    const second = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    const h = await json(await call("GET", "/api/numbers/history", p.cookie));
    expect(h.days.map((d: { date: string }) => d.date)).toEqual(["2026-12-10", "2026-12-09"]);
    expect(h.days[1]).toEqual({ date: "2026-12-09", numberOfTheDay: first.numberOfTheDay, personalDay: first.core.personalDay, fourDigit: first.fourDigit[0], set: first.sets[0] });
    expect(h.days[0].fourDigit).toEqual(second.fourDigit[0]);

    // Another person's copy of the sealed bytes doesn't open under their id.
    const q = await withProfile();
    await buy(q.uid, q.cookie, 14);
    await admin`insert into number_day (user_id, local_date, algo_version, sealed) values (${q.uid}, '2026-12-10', 'v1.w0', ${row!.sealed})`;
    expect((await call("GET", "/api/numbers/today/full", q.cookie)).status).toBe(500);

    // Download my data carries the days.
    const exported = await json(await app.request("/api/export?part=numbers", { headers: { cookie: p.cookie, "sec-fetch-site": "same-origin" } }, e));
    expect(exported.rows[0].days.map((d: { date: string }) => d.date)).toEqual(["2026-12-10", "2026-12-09"]);
    clock = at;
  });

  it("clears today's numbers when the details change, everything when Numbers is turned off, and keeps 90 days", async () => {
    const p = await withProfile();
    await buy(p.uid, p.cookie, 30);
    const seal = (await admin<{ sealed: Uint8Array }[]>`select sealed from numbers_profile where user_id = ${p.uid}`)[0]!.sealed;
    await admin`insert into number_day (user_id, local_date, algo_version, sealed) values (${p.uid}, '2026-09-10', 'v1', ${seal}), (${p.uid}, '2026-09-11', 'v1', ${seal})`;
    await call("GET", "/api/numbers/today/full", p.cookie);
    const dates = async () => (await admin<{ d: string }[]>`select local_date::text as d from number_day where user_id = ${p.uid} order by 1`).map((r) => r.d);
    // 9 Dec keeps 90 days back to 11 Sep.
    expect(await dates()).toEqual(["2026-09-11", "2026-12-09"]);
    expect((await call("PUT", "/api/numbers/me", p.cookie, { birth: "1991-05-14", calculateAs: "male", expression: null, sounds: true, understood: true })).status).toBe(200);
    expect(await dates()).toEqual(["2026-09-11"]);
    expect((await call("DELETE", "/api/numbers/me", p.cookie, {})).status).toBe(200);
    expect(await dates()).toEqual([]);
  });

  it("gives numbers for the date to pass holders, the same for everyone, today to 6 days ahead only", async () => {
    const p = await withProfile();
    const q = await withProfile();
    expect((await call("GET", "/api/numbers/date/2026-12-10", p.cookie)).status).toBe(402);
    await buy(p.uid, p.cookie, 14);
    await buy(q.uid, q.cookie, 14);
    const a = await json(await call("GET", "/api/numbers/date/2026-12-10", p.cookie));
    expect(a).toMatchObject({ date: "2026-12-10", universalDay: 5, numberOfTheDay: 5 });
    expect(await json(await call("GET", "/api/numbers/date/2026-12-10", q.cookie))).toEqual(a);
    for (const bad of ["2026-12-08", "2026-12-16", "2026-02-30", "nope"]) expect((await call("GET", `/api/numbers/date/${bad}`, p.cookie)).status).toBe(400);
    expect((await call("GET", "/api/numbers/date/2026-12-15", p.cookie)).status).toBe(200);
  });
});

describe("Points per layer: a published version starts at each person's next midnight", () => {
  const points = (lifePath: number) => ({ lifePath, personalDay: 3, expression: 2, personalYear: 1, personalMonth: 1, birthDay: 1, kuaOwn: 2, kuaFeeder: 2, kuaDrain: -1, dayFeedsKua: 1, dayClashesKua: -1, loShuMissing: 1, sounds: { 8: 2, 9: 1, 6: 1, 4: -3 } });
  const datePoints = { universalDay: 3, weekdayPlanet: 2, universalMonth: 1, universalYear: 1, dayOfMonth: 1, stemElement: 2, branchElement: 1, feedsStem: 1, sounds: { 8: 0, 9: 0, 6: 0, 4: 0 } };

  it("keeps today on the old points, uses the new ones from the next local day, and freezes published versions", async () => {
    await admin`delete from numbers_weights`;
    const p = await withProfile();
    await buy(p.uid, p.cookie, 30);
    const before = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    const freeBefore = await json(await call("GET", "/api/numbers/today", p.cookie));
    // Published at 15:00 on 9 Dec in Singapore (clock is 16:00): today stays on w0, even for a day not yet kept.
    await admin`insert into numbers_weights (version, personal, date, published_at) values (1, ${JSON.stringify(points(-5))}::jsonb, ${JSON.stringify(datePoints)}::jsonb, '2026-12-09T07:00:00Z')`;
    await admin`delete from number_day where user_id = ${p.uid}`;
    expect(await json(await call("GET", "/api/numbers/today/full", p.cookie))).toEqual(before);
    expect(await json(await call("GET", "/api/numbers/today", p.cookie))).toEqual(freeBefore);

    const at = clock;
    clock += 86_400_000;
    const next = await json(await call("GET", "/api/numbers/today/full", p.cookie));
    const [row] = await admin<{ v: string }[]>`select algo_version as v from number_day where user_id = ${p.uid} and local_date = '2026-12-10'`;
    expect(row!.v).toBe("v1.w1");
    // Life Path at −5 shows in the reasons; the free number of the day uses the same points.
    expect(next.digits.flatMap((d: { why: [string, number][] }) => d.why).filter(([r]: [string, number]) => r === "lifePath")).toEqual([["lifePath", -5]]);
    expect((await json(await call("GET", "/api/numbers/today", p.cookie))).numberOfTheDay).toBe(next.numberOfTheDay);
    // The date list too: sounds at 0 leave no sound reasons.
    const d = await json(await call("GET", "/api/numbers/date/2026-12-11", p.cookie));
    expect(d.digits.flatMap((x: { why: [string, number][] }) => x.why).some(([r]: [string, number]) => r === "sounds")).toBe(false);
    clock = at;

    await expect(admin`update numbers_weights set personal = ${JSON.stringify(points(1))}::jsonb where version = 1`).rejects.toThrow(/fixed/);
    await expect(admin`delete from numbers_weights where version = 1`).rejects.toThrow(/fixed/);
    // Deleting the staff account that published it still works: only "by whom" is cleared.
    const s = await person();
    await admin`update numbers_weights set published_by = ${s.uid} where version = 1`;
    await admin`delete from "user" where id = ${s.uid}`;
    expect((await admin<{ by: string | null }[]>`select published_by as by from numbers_weights where version = 1`)[0]!.by).toBeNull();
    await admin`insert into numbers_weights (version, personal, date) values (2, ${JSON.stringify(points(1))}::jsonb, ${JSON.stringify(datePoints)}::jsonb)`;
    await expect(admin`insert into numbers_weights (version, personal, date) values (3, ${JSON.stringify(points(1))}::jsonb, ${JSON.stringify(datePoints)}::jsonb)`).rejects.toThrow(/numbers_weights_one_draft_uq/);
    await admin`delete from numbers_weights`.catch(() => undefined);
  });
});

