import { computePatterns } from "@astro/app-core/patterns";
import { dueCheckIns } from "@astro/app-core/check-ins";
import { DrawError } from "@astro/app-core/draw/errors";
import { findToday, getReading, startDraw } from "@astro/app-core/draw/service";
import { listReadings } from "@astro/app-core/journal";
import { addCount, deleteReading } from "@astro/app-core/trust";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env, execution, freshIp, http, person, tcp } from "./helpers";

// Plan 5 Part 2: deleting one free reading keeps the day used; day totals hold no person.

const clock = Date.parse("2026-11-30T04:00:00Z");
const NOW = new Date(clock);
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => clock });
const run = execution();
const send = async (path: string, body: unknown, cookie: string) => {
  const res = await app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", "cf-connecting-ip": freshIp(), cookie }, body: JSON.stringify(body) }, env, run.ctx);
  await run.settle();
  return res;
};
async function completed(cookie: string, spread: "one" | "three" = "one") {
  const s = (await (await send("/api/draw/start", { spread }, cookie)).json()) as { sessionId: string };
  if (spread === "one") await send("/api/draw/pick", { sessionId: s.sessionId, stage: "single", positions: [2] }, cookie);
  return s.sessionId;
}
const user = (uid: string) => ({ kind: "user" as const, userId: uid, timeZone: "Asia/Singapore" });
const total = async (name: string) => (await admin<{ n: number }[]>`select coalesce(sum(n), 0)::int as n from daily_count where name = ${name}`)[0]!.n;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);

describe("deleting one reading", () => {
  it("removes the cards, note and check-in, marks it deleted and counts it", async () => {
    const p = await person();
    const id = await completed(p.cookie);
    await admin`insert into reading_note (session_id, body) values (${id}, 'Slow down.')`;
    await admin`insert into check_in (session_id, outcome, note) values (${id}, 'fit', 'It did.')`;
    const before = await total("reading_deleted");
    expect(await deleteReading(http, p.uid, id, NOW)).toBe("deleted");
    const [s] = await admin<{ status: string; deleted_at: Date | null }[]>`select status, deleted_at from draw_session where id = ${id}`;
    expect(s!.status).toBe("deleted");
    expect(s!.deleted_at).not.toBeNull();
    for (const t of ["draw_deck", "reading_note", "check_in"]) {
      const [n] = await admin.unsafe<{ n: number }[]>(`select count(*)::int as n from ${t} where session_id = $1`, [id]);
      expect(n!.n, t).toBe(0);
    }
    expect(await total("reading_deleted")).toBe(before + 1);
  });

  it("refuses someone else's reading, own-deck and paid draws, unfinished readings and bad ids", async () => {
    const p = await person();
    const other = await person();
    const theirs = await completed(other.cookie);
    const [own] = await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, source, completed_at)
      values (${p.uid}, 'one', '2026-11-30', 'Asia/Singapore', 'complete', 'own', 'own_deck', now()) returning id`;
    const [paid] = await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, completed_at)
      values (${p.uid}, 'one', '2026-11-30', 'Asia/Singapore', 'complete', 'paid', now()) returning id`;
    const picking = (await (await send("/api/draw/start", { spread: "one" }, p.cookie)).json()) as { sessionId: string };
    const before = await total("reading_deleted");
    for (const id of [theirs, own!.id, paid!.id, picking.sessionId, "not-a-uuid"]) expect(await deleteReading(http, p.uid, id, NOW), id).toBe("missing");
    const [n] = await admin<{ n: number }[]>`select count(*)::int as n from draw_session where status = 'deleted' and id in (${theirs}, ${own!.id}, ${paid!.id}, ${picking.sessionId})`;
    expect(n!.n).toBe(0);
    expect(await total("reading_deleted")).toBe(before);
  });

  it("keeps today's free draw used, for that spread only", async () => {
    const p = await person();
    const id = await completed(p.cookie);
    await deleteReading(http, p.uid, id, NOW);
    const err = await startDraw(http, user(p.uid), "one", NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DrawError);
    expect((err as DrawError).code).toBe("daily_limit");
    expect((err as DrawError).details).toMatchObject({ deleted: true });
    expect((err as DrawError).details).not.toHaveProperty("sessionId");
    expect((await findToday(http, user(p.uid), "one", NOW))?.status).toBe("deleted");
    const three = await startDraw(http, user(p.uid), "three", NOW);
    expect(three.status).toBe("picking");
  });

  it("leaves no trace in the Journal, Patterns, due check-ins or the reading page", async () => {
    const p = await person();
    const id = await completed(p.cookie);
    // Make it eight days old so its check-in is due, then delete it.
    await admin`update draw_session set completed_at = now() - interval '8 days', created_at = now() - interval '8 days' where id = ${id}`;
    expect((await dueCheckIns(http, p.uid, new Date())).map((d) => d.sessionId)).toContain(id);
    await deleteReading(http, p.uid, id, NOW);
    expect((await listReadings(http, p.uid, {})).items.map((i) => i.id)).not.toContain(id);
    expect((await computePatterns(http, p.uid, "all", NOW)).readings).toBe(0);
    expect((await dueCheckIns(http, p.uid, new Date())).map((d) => d.sessionId)).not.toContain(id);
    await expect(getReading(http, user(p.uid), id, NOW)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("day totals", () => {
  it("adds up within a UTC day and starts again the next day", async () => {
    await admin`delete from daily_count where name = 'share_image'`;
    await addCount(http, "share_image", new Date("2026-11-30T23:00:00Z"));
    await addCount(http, "share_image", new Date("2026-11-30T23:59:00Z"));
    await addCount(http, "share_image", new Date("2026-12-01T00:01:00Z"));
    const rows = await admin<{ day: string; n: number }[]>`select to_char(day, 'YYYY-MM-DD') as day, n from daily_count where name = 'share_image' order by day`;
    expect(rows).toEqual([{ day: "2026-11-30", n: 2 }, { day: "2026-12-01", n: 1 }]);
  });
});

describe("the promise", () => {
  it("serves the landing page's four promises, with published wording over the defaults", async () => {
    const res = await app.request("/api/promise", {}, env);
    expect(res.status).toBe(200);
    const p = (await res.json()) as { title: string; items: { title: string; body: string }[] };
    expect(p.title).toBe("Four things we'll never change.");
    expect(p.items.map((i) => i.title)).toEqual(["Your daily card is free, forever", "No ads, no trackers", "Shuffles you can verify", "Your readings stay yours"]);
    await admin`insert into text_version (kind, snapshot) values ('landing', ${JSON.stringify({ "landing.promise.two_title": "No ads. Ever." })}::jsonb)`;
    const again = (await (await app.request("/api/promise", {}, env)).json()) as { items: { title: string }[] };
    expect(again.items[1]!.title).toBe("No ads. Ever.");
  });
});

describe("counting share images", () => {
  const count = (headers: Record<string, string>) => app.request("/api/count/share", { method: "POST", headers }, env);
  it("adds one for a member or a guest from the app, and nobody else", async () => {
    const before = await total("share_image");
    const p = await person();
    expect((await count({ origin: env.APP_URL, cookie: p.cookie })).status).toBe(204);
    const guestRes = await send("/api/draw/start", { spread: "one", timeZone: "Asia/Singapore" }, "");
    const guest = /(astro_guest=[^;]+)/.exec(guestRes.headers.get("set-cookie") ?? "")![1]!;
    expect((await count({ origin: env.APP_URL, cookie: guest })).status).toBe(204);
    expect((await count({ origin: "https://evil.example", cookie: p.cookie })).status).toBe(403);
    expect((await count({ origin: env.APP_URL })).status).toBe(401);
    expect(await total("share_image")).toBe(before + 2);
  });
});
