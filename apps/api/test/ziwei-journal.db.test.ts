import { resetAndMigrate } from "@astro/db/testing";
import { DAY_LEAN_ON } from "@astro/meanings/ziwei-day";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/index";
import { admin, closeAll, dbUrl, env as baseEnv, freshIp, http, person, tcp } from "./helpers";

// Zi Wei Part C3: saved monthly readings and daily insights in the Journal, woven in with tarot readings by time.
const env = { ...baseEnv, ZIWEI_DATA_KEY: "0123456789abcdef".repeat(4) };
const now = Date.parse("2026-12-10T04:00:00Z"); // 12:00 on 10 Dec in Singapore
const app = createApp({ db: () => http, txDb: () => ({ db: tcp, end: async () => {} }), now: () => now });
const get = (path: string, cookie: string) => app.request(path, { headers: { cookie } }, env);
const post = (path: string, cookie: string, body: unknown) => app.request(path, { method: "POST", headers: { origin: env.APP_URL, "content-type": "application/json", cookie, "cf-connecting-ip": freshIp() }, body: JSON.stringify(body) }, env);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- test reads arbitrary JSON shapes
const json = async (res: Response) => (await res.json()) as any;
const data = { palace: "career", branch: "si", help: { star: "tai_yang", palace: "home" }, watch: { star: "tian_tong", palace: "parents" } };
const month = { kind: "month", period: "2026-11", localDay: "2026-12-09", data: { ...data, lunar: { month: 11, leap: false } } };
const day = { kind: "day", period: "2026-12-10", localDay: "2026-12-10", data: { ...data, help: { star: "tai_yin", palace: "children" } } };
/** A finished tarot draw, completed at `at`. */
const draw = async (uid: string, at: string) =>
  (await admin<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, completed_at, created_at) values (${uid}, 'one', ${at.slice(0, 10)}, 'Asia/Singapore', 'complete', 'daily', ${at}, ${at}) returning id`)[0]!.id;

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
  await admin`insert into app_setting (key, value) values ('ziwei_enabled', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
});
afterAll(closeAll);

describe("Zi Wei in the Journal", () => {
  it("saves a month once, and a day only with a pass, only for today", async () => {
    const p = await person();
    expect(await json(await post("/api/ziwei/journal", p.cookie, month))).toEqual({ ok: true, saved: true });
    expect(await json(await post("/api/ziwei/journal", p.cookie, month))).toEqual({ ok: true, saved: false });
    expect((await post("/api/ziwei/journal", p.cookie, day)).status).toBe(402);
    await admin`insert into daily_pass (user_id, days, status, starts_on, ends_on, time_zone, currency, amount_minor, stripe_mode) values (${p.uid}, 14, 'paid', '2026-12-01', '2026-12-14', 'Asia/Singapore', 'sgd', 900, 'live')`;
    expect((await post("/api/ziwei/journal", p.cookie, { ...day, period: "2026-12-09", localDay: "2026-12-09" })).status).toBe(400);
    expect((await post("/api/ziwei/journal", p.cookie, { ...month, period: "2025-11", localDay: "2025-11-20" })).status).toBe(400);
    expect((await post("/api/ziwei/journal", p.cookie, { ...day, data: { ...data, palace: "fame" } })).status).toBe(400);
    expect((await post("/api/ziwei/journal", p.cookie, { ...day, data: { ...data, note: "x" } })).status).toBe(400);
    expect((await json(await post("/api/ziwei/journal", p.cookie, day))).saved).toBe(true);

    const list = await json(await get("/api/journal?filter=ziwei", p.cookie));
    expect(list.items.map((i: { ziwei: { kind: string } }) => i.ziwei.kind).sort()).toEqual(["day", "month"]);
    const dayId = list.items.find((i: { ziwei: { kind: string } }) => i.ziwei.kind === "day").id;
    const dayEntry = await json(await get(`/api/ziwei/entry/${dayId}`, p.cookie));
    expect(dayEntry).toMatchObject({ kind: "day", period: "2026-12-10", leanOn: DAY_LEAN_ON.en.career, data: { palace: "career" } });
    expect((await get(`/api/ziwei/entry/${dayId}`, (await person()).cookie)).status).toBe(404);

    expect((await json(await get("/api/export?part=ziwei_journal", p.cookie))).rows).toHaveLength(2);
  });

  it("weaves Zi Wei items in with tarot readings by time, page by page", async () => {
    const p = await person();
    const ids: string[] = [];
    for (let i = 0; i < 25; i++) ids.push(await draw(p.uid, `2026-11-${String(i + 1).padStart(2, "0")}T01:00:00Z`));
    // A month entry saved between two draws.
    await admin`insert into ziwei_entry (user_id, kind, period, local_day, data, created_at) values (${p.uid}, 'month', '2026-10', '2026-11-20', ${JSON.stringify(data)}::jsonb, '2026-11-20T12:00:00Z')`;
    const first = await json(await get("/api/journal", p.cookie));
    expect(first.items).toHaveLength(20);
    const at = first.items.findIndex((i: { ziwei?: unknown }) => i.ziwei);
    expect(at).toBe(5); // draws of 25, 24, 23, 22, 21 Nov, then the entry of 20 Nov 12:00, then 20 Nov 01:00
    const second = await json(await get(`/api/journal?cursor=${encodeURIComponent(first.nextCursor)}`, p.cookie));
    const seen = [...first.items, ...second.items].map((i: { id: string }) => i.id);
    expect(seen).toHaveLength(26);
    expect(new Set(seen).size).toBe(26);
    expect(second.nextCursor).toBeNull();
    // The calendar: the whole month at once, Zi Wei included, and its own filter lists only those.
    const month = await json(await get("/api/journal?filter=all&month=2026-11", p.cookie));
    expect(month.items.map((i: { id: string }) => i.id)).toEqual(seen);
    expect(month.months).toEqual(["2026-11"]);
    expect((await json(await get("/api/journal?filter=ziwei&month=2026-11", p.cookie))).items).toHaveLength(1);
    expect((await json(await get("/api/journal?filter=ziwei&month=2026-10", p.cookie))).items).toHaveLength(0);
    // Other filters leave Zi Wei out; the Zi Wei filter leaves tarot out.
    expect((await json(await get("/api/journal?filter=one", p.cookie))).items.some((i: { ziwei?: unknown }) => i.ziwei)).toBe(false);
    expect((await json(await get("/api/journal?filter=ziwei", p.cookie))).items).toHaveLength(1);
  });
});
