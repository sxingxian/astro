import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { DEFAULT_DATE_POINTS, DEFAULT_PERSONAL_POINTS } from "@astro/numbers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { copyToDraft, discardDraft, methodWeeks, publishDraft, readPoints, saveDraft, weightsState } from "@/lib/numbers";
import { listPasses } from "@/lib/orders";

// Portal → Numbers (Part B3), run as the portal's own database role so its grants are checked too.
const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const root = createDb(url);
const db = createDb(url.replace("migrator:migrator", "astro_admin:astro_admin"));
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const admin = { id: "a1", role: "admin" as const, email: "admin@example.com" };
const audits: { action: string; summary: Record<string, unknown> }[] = [];
const audit = async (e: { action: string; summary: Record<string, unknown> }) => void audits.push(e);
const points = (lifePath: number) => ({ personal: { ...DEFAULT_PERSONAL_POINTS, lifePath }, date: { ...DEFAULT_DATE_POINTS, sounds: { ...DEFAULT_DATE_POINTS.sounds, 4: 0 } } });

beforeAll(async () => {
  await resetAndMigrate(url);
  await root.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('a1', 'a', 'admin@example.com', true)`;
});
afterAll(async () => {
  await db.$client.end();
  await root.$client.end();
});

describe("Numbers points in the portal", () => {
  it("starts on the built-in defaults; a draft changes nothing until it's published", async () => {
    const s = await weightsState(db, owner);
    expect(s).toEqual({ live: { version: 0, personal: DEFAULT_PERSONAL_POINTS, date: DEFAULT_DATE_POINTS, publishedAt: null, by: null }, draft: null, history: [] });
    await saveDraft(db, owner, points(2), audit);
    await saveDraft(db, owner, points(4), audit);
    const d = await weightsState(db, owner);
    expect(d.draft).toMatchObject({ version: 1, personal: { lifePath: 4 }, publishedAt: null });
    expect(d.live.version).toBe(0);
  });

  it("publishes with the changed points in the audit log, then won't publish the same points twice", async () => {
    const v = await publishDraft(db, owner, new Date("2026-12-10T00:00:00Z"), audit);
    expect(v).toBe(1);
    expect(audits.at(-1)).toEqual({ action: "numbers.publish", entity: "numbers_weights", entityId: "1", summary: { version: 1, changes: "personal lifePath 3 → 4; date sound 4 -3 → 0" } });
    const s = await weightsState(db, owner);
    expect(s.live).toMatchObject({ version: 1, by: "owner@example.com", publishedAt: "2026-12-10T00:00:00.000Z" });
    expect(s.draft).toBeNull();
    await saveDraft(db, owner, points(4), audit);
    await expect(publishDraft(db, owner, new Date(), audit)).rejects.toMatchObject({ status: 409, code: "no_changes" });
    await discardDraft(db, owner, audit);
    expect((await weightsState(db, owner)).draft).toBeNull();
  });

  it("copies an earlier version or the defaults into the draft as the next version", async () => {
    await copyToDraft(db, owner, 0, audit);
    expect((await weightsState(db, owner)).draft).toMatchObject({ version: 2, personal: { lifePath: 3 } });
    await copyToDraft(db, owner, 1, audit);
    expect((await weightsState(db, owner)).draft).toMatchObject({ version: 2, personal: { lifePath: 4 } });
    await expect(copyToDraft(db, owner, 9, audit)).rejects.toMatchObject({ status: 404 });
  });

  it("is owner only, and refuses bad points", async () => {
    await expect(weightsState(db, admin)).rejects.toMatchObject({ status: 403 });
    await expect(saveDraft(db, admin, points(1), audit)).rejects.toMatchObject({ status: 403 });
    expect(() => readPoints({ personal: { ...DEFAULT_PERSONAL_POINTS, lifePath: 9 }, date: DEFAULT_DATE_POINTS })).toThrow(expect.objectContaining({ status: 400, code: "invalid_points" }));
    expect(() => readPoints({ personal: { ...DEFAULT_PERSONAL_POINTS, evil: 1 }, date: DEFAULT_DATE_POINTS })).toThrow(expect.objectContaining({ status: 400 }));
  });

  it("can't change a published version, even as the portal's database role", async () => {
    await expect(db.$client`update numbers_weights set personal = '{}'::jsonb where version = 1`).rejects.toThrow(/fixed/);
    await expect(db.$client`delete from numbers_weights where version = 1`).rejects.toThrow(/fixed/);
  });
});

describe("Daily passes in Orders", () => {
  it("lists paid passes newest first, filters by email, and can't read Stripe's session or refund ids", async () => {
    await root.$client`insert into "user" (id, name, email, email_verified) values ('p1', 'p', 'Pat@example.com', true), ('p2', 'q', 'quinn@example.com', true)`;
    await root.$client`insert into daily_pass (user_id, days, status, currency, amount_minor, stripe_mode, stripe_session_id, payment_intent, time_zone, starts_on, ends_on, created_at) values
      ('p1', 14, 'paid', 'sgd', 1200, 'live', 'cs_1', 'pi_1', 'Asia/Singapore', '2026-12-09', '2026-12-22', '2026-12-09T08:00:00Z'),
      ('p2', 30, 'refunded', 'usd', 1600, 'test', 'cs_2', 'pi_2', 'UTC', '2026-12-10', '2027-01-08', '2026-12-10T08:00:00Z'),
      ('p2', 14, 'awaiting_payment', 'usd', 900, 'test', 'cs_3', null, 'UTC', null, null, '2026-12-10T09:00:00Z')`;
    const all = await listPasses(db, admin, {});
    expect(all.map((p) => [p.email, p.days, p.status, p.startsOn, p.endsOn])).toEqual([["quinn@example.com", 30, "refunded", "2026-12-10", "2027-01-08"], ["Pat@example.com", 14, "paid", "2026-12-09", "2026-12-22"]]);
    expect((await listPasses(db, admin, { email: "pat@EXAMPLE.com" })).map((p) => p.paymentIntent)).toEqual(["pi_1"]);
    await expect(listPasses(db, { id: "m1", role: "moderator", email: "m@example.com" }, {})).rejects.toMatchObject({ status: 403 });
    await expect(db.$client`select stripe_session_id from daily_pass`).rejects.toThrow(/permission denied/);
    await expect(db.$client`select refund_id from daily_pass`).rejects.toThrow(/permission denied/);
  });
});

describe("Pattern method counts", () => {
  it("lists the last 8 weeks newest first, owner only, and the portal can't write them or read anyone's record", async () => {
    await root.$client`insert into numbers_method_week (week_start, method, shown, yes, no) values ('2026-12-14', 'triangle12', 40, 9, 2), ('2026-12-14', 'mirror', 30, 1, 4), ('2026-10-05', 'triangle12', 5, 1, 0)`;
    const weeks = await methodWeeks(db, owner, new Date("2026-12-20T00:00:00Z"));
    expect(weeks).toEqual([
      { week: "2026-12-14", method: "mirror", shown: 30, yes: 1, no: 4 },
      { week: "2026-12-14", method: "triangle12", shown: 40, yes: 9, no: 2 }
    ]);
    await expect(methodWeeks(db, admin)).rejects.toThrow();
    await expect(db.$client`update numbers_method_week set yes = 100`).rejects.toThrow(/permission denied/);
    await expect(db.$client`select * from numbers_record`).rejects.toThrow(/permission denied/);
  });
});
