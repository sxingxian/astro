import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deckCards, DRAW_DECKS } from "@astro/cards";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cardImage, handlePartnerCall, sign, type Envelope, type Method, type PartnerResult } from "../src/partner";
import { admin, closeAll, dbUrl, http } from "./helpers";

const KEY = "a".repeat(64);
const clock = Date.now();
let limited = false;
const deps = () => ({ db: http, key: KEY, now: () => clock, limit: async () => !limited, appUrl: "https://app.example/" });

async function envelope(method: Method, args: Record<string, unknown>, opts: { key?: string; ts?: number } = {}): Promise<Envelope> {
  const base = { method, args, ts: opts.ts ?? clock, nonce: randomUUID().replace(/-/g, "") };
  return { ...base, sig: await sign(opts.key ?? KEY, base) };
}
const call = async <T>(method: Method, args: Record<string, unknown>) => (await handlePartnerCall(deps(), await envelope(method, args))) as PartnerResult<T>;
const on = (v: boolean) => admin`insert into app_setting (key, value) values ('telegram_partner_on', ${v}::text::jsonb) on conflict (key) do update set value = excluded.value`;

type Start = { sessionId: string; spread: string; decks: { stage: string; size: number; fingerprint: string; picks: number[] }[] };
type Reading = { status: string; cards: { cardId: string; meaning: string; orientation: string; image: string | null }[]; reveal: { order: string[]; salt: string }[] | null };

beforeAll(async () => {
  await resetAndMigrate(dbUrl);
});
afterAll(closeAll);
beforeEach(async () => {
  limited = false;
  await on(true);
});

describe("partner calls: who may call", () => {
  it("refuses a wrong key, an old call, a missing key and a malformed envelope", async () => {
    const person = randomUUID();
    expect(await handlePartnerCall(deps(), await envelope("status", {}, { key: "b".repeat(64) }))).toEqual({ ok: false, error: "unauthorized" });
    expect(await handlePartnerCall(deps(), await envelope("status", {}, { ts: clock - 61_000 }))).toEqual({ ok: false, error: "unauthorized" });
    expect(await handlePartnerCall({ ...deps(), key: undefined }, await envelope("status", {}))).toEqual({ ok: false, error: "unauthorized" });
    expect(await handlePartnerCall(deps(), { method: "status", args: {} })).toEqual({ ok: false, error: "unauthorized" });
    // Signed for one person, sent for another.
    const e = await envelope("forgetPerson", { person });
    expect(await handlePartnerCall(deps(), { ...e, args: { person: randomUUID() } })).toEqual({ ok: false, error: "unauthorized" });
  });

  it("refuses unknown arguments, rate-limited calls, and everything but status and forget while off", async () => {
    expect(await call("startDraw", { person: randomUUID(), spread: "one", timeZone: "Asia/Singapore", deck: "astro", extra: 1 })).toEqual({ ok: false, error: "bad_request" });
    expect(await call("startDraw", { person: "123", spread: "one", timeZone: "Asia/Singapore", deck: "astro" })).toEqual({ ok: false, error: "bad_request" });
    limited = true;
    expect(await call("status", {})).toEqual({ ok: false, error: "rate_limited" });
    limited = false;
    await on(false);
    expect(await call("status", {})).toEqual({ ok: true, data: { on: false, paused: false, insights: false, ziwei: false, numbers: false } });
    expect(await call("startDraw", { person: randomUUID(), spread: "one", timeZone: "Asia/Singapore", deck: "astro" })).toEqual({ ok: false, error: "off" });
    expect(await call("forgetPerson", { person: randomUUID() })).toEqual({ ok: true, data: { deleted: 0 } });
  });
});

describe("partner status: Zi Wei and Numbers", () => {
  it("says each is on only with its portal switch and its keys", async () => {
    const set = (k: string, v: boolean) => admin`insert into app_setting (key, value) values (${k}, ${v}::text::jsonb) on conflict (key) do update set value = excluded.value`;
    const status = async (keys?: { ziwei: boolean; numbers: boolean }) =>
      ((await handlePartnerCall({ ...deps(), keys }, await envelope("status", {}))) as PartnerResult<{ ziwei: boolean; numbers: boolean }>);
    await Promise.all([set("ziwei_enabled", true), set("numbers_enabled", false)]);
    expect(await status({ ziwei: true, numbers: true })).toMatchObject({ ok: true, data: { ziwei: true, numbers: false } });
    expect(await status({ ziwei: false, numbers: true })).toMatchObject({ ok: true, data: { ziwei: false, numbers: false } });
    await set("numbers_enabled", true);
    expect(await status({ ziwei: true, numbers: true })).toMatchObject({ ok: true, data: { ziwei: true, numbers: true } });
    expect(await status()).toMatchObject({ ok: true, data: { ziwei: false, numbers: false } });
    await Promise.all([set("ziwei_enabled", false), set("numbers_enabled", false)]);
  });
});

describe("partner readings", () => {
  it("draws one card: fingerprint first, nothing revealed before the pick, meanings and reveal after, then the daily limit", async () => {
    const person = randomUUID();
    const start = await call<Start>("startDraw", { person, spread: "one", timeZone: "Asia/Singapore", deck: "astro" });
    expect(start.ok).toBe(true);
    const s = (start as { data: Start }).data;
    expect(s.decks).toEqual([{ stage: "single", size: 78, fingerprint: expect.stringMatching(/^[0-9a-f]{32}$/), picks: [] }]);
    expect(JSON.stringify(start)).not.toMatch(/order|salt|orientations/);

    // Starting again the same day returns the same reading.
    const again = await call<Start>("startDraw", { person, spread: "one", timeZone: "Asia/Singapore", deck: "astro" });
    expect((again as { data: Start }).data.sessionId).toBe(s.sessionId);

    const before = await call<Reading>("getReading", { person, sessionId: s.sessionId });
    expect((before as { data: Reading }).data).toMatchObject({ status: "picking", cards: [], reveal: null });

    const picked = await call<{ status: string; cards: { cardId: string }[] }>("pick", { person, sessionId: s.sessionId, stage: "single", positions: [4] });
    expect(picked).toMatchObject({ ok: true, data: { status: "complete", cards: [{ position: 4 }] } });

    const after = (await call<Reading>("getReading", { person, sessionId: s.sessionId })) as { data: Reading };
    expect(after.data.status).toBe("complete");
    expect(after.data.cards).toHaveLength(1);
    expect(after.data.cards[0]!.meaning.length).toBeGreaterThan(20);
    const c = after.data.cards[0]!;
    expect(c.image).toBe(`https://app.example/cards/astro/${c.cardId}${c.orientation === "reversed" ? "-r" : ""}.jpg`);
    expect(after.data.reveal![0]!.order).toHaveLength(78);

    const limit = await call("startDraw", { person, spread: "one", timeZone: "Asia/Singapore", deck: "astro" });
    expect(limit).toMatchObject({ ok: false, error: "daily_limit" });
    // The other spread is still free today.
    expect(await call("startDraw", { person, spread: "three", timeZone: "Asia/Singapore", deck: "astro_marseille" })).toMatchObject({ ok: true, data: { deck: "astro_marseille" } });
  });

  it("draws three pairs in two stages, and keeps people apart", async () => {
    const person = randomUUID();
    const s = ((await call<Start>("startDraw", { person, spread: "three", timeZone: "Asia/Singapore", deck: "astro" })) as { data: Start }).data;
    expect(s.decks.map((d) => [d.stage, d.size])).toEqual([["majors", 22], ["minors", 56]]);
    expect(await call("pick", { person, sessionId: s.sessionId, stage: "minors", positions: [0, 1, 2] })).toMatchObject({ ok: false, error: "wrong_stage" });
    // Someone else can't see or pick this reading.
    const other = randomUUID();
    expect(await call("getReading", { person: other, sessionId: s.sessionId })).toMatchObject({ ok: false, error: "not_found" });
    expect(await call("pick", { person: other, sessionId: s.sessionId, stage: "majors", positions: [0, 1, 2] })).toMatchObject({ ok: false, error: "not_found" });

    expect(await call("pick", { person, sessionId: s.sessionId, stage: "majors", positions: [0, 1, 2] })).toMatchObject({ ok: true, data: { status: "picking" } });
    expect(await call("pick", { person, sessionId: s.sessionId, stage: "minors", positions: [6, 7, 8] })).toMatchObject({ ok: true, data: { status: "complete" } });
    const r = (await call<Reading>("getReading", { person, sessionId: s.sessionId })) as { data: Reading };
    expect(r.data.cards).toHaveLength(6);
  });

  it("forgets a person's readings, and never someone else's", async () => {
    const person = randomUUID();
    const other = randomUUID();
    await call("startDraw", { person, spread: "one", timeZone: "UTC", deck: "astro" });
    await call("startDraw", { person, spread: "three", timeZone: "UTC", deck: "astro" });
    await call("startDraw", { person: other, spread: "one", timeZone: "UTC", deck: "astro" });
    expect(await call("forgetPerson", { person })).toEqual({ ok: true, data: { deleted: 2 } });
    const [row] = await admin<{ n: number }[]>`select count(*)::int as n from draw_session where partner_subject = ${`metadosi:${other}`}`;
    expect(row?.n).toBe(1);
  });

  it("refuses while paused, and deletes partner readings older than 30 days when new ones start", async () => {
    const person = randomUUID();
    await call("startDraw", { person, spread: "one", timeZone: "UTC", deck: "astro" });
    await admin`update draw_session set created_at = now() - interval '31 days', local_day = local_day - 31 where partner_subject = ${`metadosi:${person}`}`;
    await call("startDraw", { person: randomUUID(), spread: "one", timeZone: "UTC", deck: "astro" });
    const [row] = await admin<{ n: number }[]>`select count(*)::int as n from draw_session where partner_subject = ${`metadosi:${person}`}`;
    expect(row?.n).toBe(0);

    await admin`insert into app_setting (key, value) values ('maintenance_mode', 'true'::jsonb) on conflict (key) do update set value = excluded.value`;
    expect(await call("startDraw", { person, spread: "one", timeZone: "UTC", deck: "astro" })).toEqual({ ok: false, error: "maintenance" });
    await admin`update app_setting set value = 'false'::jsonb where key = 'maintenance_mode'`;
  });

  it("the database refuses a partner row that is also a member or a guest, or a malformed id", async () => {
    await expect(admin`insert into draw_session (guest_hash, partner_subject, spread, local_day, time_zone) values ('g', ${`metadosi:${randomUUID()}`}, 'one', '2026-12-09', 'UTC')`).rejects.toThrow(/draw_session_actor_check/);
    await expect(admin`insert into draw_session (partner_subject, spread, local_day, time_zone) values ('metadosi:12345', 'one', '2026-12-09', 'UTC')`).rejects.toThrow(/draw_session_partner_check/);
  });
});

describe("card pictures", () => {
  it("has a picture for every card of every draw deck, both ways up", () => {
    const dir = fileURLToPath(new URL("../../web/public/", import.meta.url));
    const missing = DRAW_DECKS.flatMap((deck) => deckCards(deck).flatMap((c) => [false, true].map((r) => cardImage("https://x", deck, c.id, r).replace("https://x/", ""))))
      .filter((f) => !existsSync(dir + f));
    expect(missing).toEqual([]);
  });
});
