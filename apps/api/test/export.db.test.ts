import { exportPage } from "@astro/app-core/export";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";

// Plan 5 Part 2: Download my data. Pages of 50, oldest first, the person's own rows only, nothing secret.

const clock = Date.parse("2026-11-30T04:00:00Z");
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const get = (path: string, cookie: string, site = "same-origin") => app.request(path, { headers: { cookie, "sec-fetch-site": site } }, env);
const send = async (path: string, cookie: string) => {
  const res = await app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: "{}" }, env, run.ctx);
  await run.settle();
  return res;
};

/** Seeds a finished one-card reading with its deck (The Fool, picked at position 0). */
async function reading(uid: string, at: string, extra: { private?: boolean; kind?: "daily" | "own"; status?: string; question?: string; day?: string } = {}) {
  const kind = extra.kind ?? "daily";
  const [s] = await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, private, kind, source, question, created_at, completed_at)
    values (${uid}, 'one', ${extra.day ?? at.slice(0, 10)}::date, 'Asia/Singapore', ${extra.status ?? "complete"}, ${extra.private ?? false}, ${kind}, ${kind === "own" ? "own_deck" : "sealed"}, ${extra.question ?? null}, ${at}::timestamptz, ${at}::timestamptz) returning id`;
  await admin`insert into draw_deck (session_id, stage, "order", orientations, salt, fingerprint, picks)
    values (${s!.id}, 'single', ${["the-fool", "the-magician"]}, ${["upright", "reversed"]}, ${"s".repeat(32)}, ${"f".repeat(32)}, ${[0]})`;
  return s!.id;
}

let p: Awaited<ReturnType<typeof person>>;
const ids: string[] = [];
beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  p = await person();
  // 120 readings, one a day; three of them share one completed_at to test the page boundary.
  for (let i = 0; i < 120; i++) {
    const day = new Date(Date.UTC(2026, 5, 1) + i * 86_400_000).toISOString();
    const at = i >= 49 && i <= 51 ? new Date(Date.UTC(2026, 5, 1) + 49 * 86_400_000 + 36_000_000).toISOString() : day;
    const id = await reading(p.uid, at, { day: day.slice(0, 10) });
    await admin`insert into reading_note (session_id, body) values (${id}, ${`n${i}`})`;
    ids.push(id);
  }
});
afterAll(closeAll);

async function all(part: "readings" | "paid", uid: string, includePrivate = false) {
  const rows: Record<string, unknown>[] = [];
  let cursor: string | null = null;
  const sizes: number[] = [];
  do {
    const page: { rows: unknown[]; next: string | null } = await exportPage(http, uid, part, cursor, includePrivate);
    sizes.push(page.rows.length);
    rows.push(...(page.rows as Record<string, unknown>[]));
    cursor = page.next;
  } while (cursor);
  return { rows, sizes };
}

describe("exportPage", () => {
  it("pages 50 at a time, oldest first, every reading exactly once", async () => {
    const { rows, sizes } = await all("readings", p.uid);
    expect(sizes).toEqual([50, 50, 20]);
    expect(new Set(rows.map((r) => r.notes)).size).toBe(120);
    const dates = rows.map((r) => String(r.finishedAt));
    expect([...dates].sort()).toEqual(dates);
  });

  it("includes private readings only when asked, own-deck draws with their question, never deleted ones", async () => {
    const q = await person();
    await reading(q.uid, "2026-11-01T01:00:00Z", { private: true });
    await reading(q.uid, "2026-11-02T01:00:00Z", { kind: "own", question: "What now?" });
    await reading(q.uid, "2026-11-03T01:00:00Z", { status: "deleted" });
    expect((await all("readings", q.uid)).rows.map((r) => r.kind)).toEqual(["own"]);
    const withPrivate = (await all("readings", q.uid, true)).rows;
    expect(withPrivate.map((r) => [r.kind, r.private])).toEqual([["daily", true], ["own", false]]);
    expect(withPrivate[1]!.question).toBe("What now?");
  });

  it("gives each card's name, place and orientation, with the notes and check-in", async () => {
    const q = await person();
    const id = await reading(q.uid, "2026-11-05T01:00:00Z");
    await admin`insert into reading_note (session_id, body) values (${id}, 'Slow down.')`;
    await admin`insert into check_in (session_id, outcome, note) values (${id}, 'partly', 'Some of it.')`;
    const [r] = (await all("readings", q.uid)).rows;
    expect(r).toMatchObject({ date: "2026-11-05", spread: "one", cards: [{ place: "card", name: "The Fool", orientation: "upright" }], notes: "Slow down.", checkIn: { outcome: "partly", note: "Some of it." } });
  });

  it("never includes someone else's rows, or anything secret", async () => {
    const other = await person();
    await reading(other.uid, "2026-11-06T01:00:00Z");
    await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, stripe_session_id, payment_intent, draft)
      values (${p.uid}, 'ai', 'one', 'Will it work?', 'sgd', 700, 'ready', 'Asia/Singapore', '2026-11-06', 'cs_secret', 'pi_secret', ${JSON.stringify({ paragraphs: ["A first paragraph.", "More."], closing: "Go well." })}::jsonb)`;
    const mine = await all("readings", p.uid);
    expect(mine.rows).toHaveLength(120);
    const paid = (await all("paid", p.uid)).rows;
    expect(paid).toEqual([{ date: "2026-11-06", kind: "ai", spread: "one", question: "Will it work?", status: "ready", price: { amount: "7.00", currency: "SGD" }, reading: ["A first paragraph.", "More.", "Go well."], readerName: null, followUp: null, review: null }]);
    const account = (await exportPage(http, p.uid, "account", null, false)).rows[0] as Record<string, unknown>;
    expect(Object.keys(account).sort()).toEqual(["email", "joined", "name", "timeZone"]);
    const banned = /password|secret|salt|token|stripe|session|user_?id|guest|fingerprint|payment/i;
    const keys = (v: unknown): string[] => (v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []);
    for (const k of keys([...mine.rows, ...paid, account])) expect(k).not.toMatch(banned);
    expect(JSON.stringify(paid)).not.toMatch(/cs_secret|pi_secret/);
  });

  it("leaves out checkouts that were never paid", async () => {
    const q = await person();
    await admin`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day)
      values (${q.uid}, 'ai', 'one', 'Never paid', 'sgd', 700, 'expired', 'Asia/Singapore', '2026-11-06'), (${q.uid}, 'ai', 'one', 'Still open', 'sgd', 700, 'awaiting_payment', 'Asia/Singapore', '2026-11-06')`;
    expect((await all("paid", q.uid)).rows).toEqual([]);
  });
});

describe("export routes", () => {
  it("answers only the signed-in person, from the app itself", async () => {
    expect((await app.request("/api/export?part=account", { headers: { "sec-fetch-site": "same-origin" } }, env)).status).toBe(401);
    expect((await get("/api/export?part=account", p.cookie, "cross-site")).status).toBe(403);
    expect((await get("/api/export?part=nope", p.cookie)).status).toBe(400);
    expect((await get("/api/export?part=readings&cursor=%%%", p.cookie)).status).toBe(400);
    const res = await get("/api/export?part=readings", p.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const page = (await res.json()) as { rows: unknown[]; next: string | null };
    expect(page.rows).toHaveLength(50);
    expect(typeof page.next).toBe("string");
  });

  it("counts a finished download", async () => {
    const before = (await admin<{ n: number }[]>`select coalesce(sum(n), 0)::int as n from daily_count where name = 'data_download'`)[0]!.n;
    expect((await send("/api/export/done", p.cookie)).status).toBe(200);
    const after = (await admin<{ n: number }[]>`select coalesce(sum(n), 0)::int as n from daily_count where name = 'data_download'`)[0]!.n;
    expect(after).toBe(before + 1);
  });
});
