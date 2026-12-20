import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDashboard } from "@/lib/dashboard";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const now = new Date("2026-11-27T12:00:00Z");

beforeAll(async () => {
  await resetAndMigrate(url);
  await db.$client`insert into "user" (id, name, email, email_verified, two_factor_enabled, created_at) values
    ('u1', 'a', 'a@example.com', true, true, '2026-11-27T01:00:00Z'),
    ('u2', 'b', 'b@example.com', true, false, '2026-11-24T01:00:00Z'),
    ('u3', 'c', 'c@example.com', true, false, '2026-11-01T01:00:00Z')`;
  await db.$client`insert into draw_session (id, user_id, spread, local_day, time_zone, status, created_at, completed_at) values
    ('00000000-0000-0000-0000-000000000001', 'u1', 'one',   '2026-11-27', 'UTC', 'complete', '2026-11-27T02:00:00Z', '2026-11-27T02:01:00Z'),
    ('00000000-0000-0000-0000-000000000002', 'u1', 'three', '2026-11-27', 'UTC', 'complete', '2026-11-27T03:00:00Z', '2026-11-27T03:05:00Z'),
    ('00000000-0000-0000-0000-000000000003', 'u2', 'one',   '2026-11-25', 'UTC', 'complete', '2026-11-25T02:00:00Z', '2026-11-25T02:01:00Z'),
    ('00000000-0000-0000-0000-000000000004', 'u2', 'one',   '2026-11-27', 'UTC', 'picking',  '2026-11-27T04:00:00Z', null),
    ('00000000-0000-0000-0000-000000000005', 'u3', 'one',   '2026-11-10', 'UTC', 'complete', '2026-11-10T02:00:00Z', '2026-11-10T02:01:00Z')`;
  // Plan 5: people coming back (u4 within 7 days, u5 11 days apart, u6 after deleting a reading), guests, own deck.
  await db.$client`insert into "user" (id, name, email, email_verified, created_at) values
    ('u4', 'd', 'd@example.com', true, '2026-11-01T01:00:00Z'), ('u5', 'e', 'e@example.com', true, '2026-11-01T01:00:00Z'), ('u6', 'f', 'f@example.com', true, '2026-11-01T01:00:00Z')`;
  await db.$client`insert into draw_session (id, user_id, guest_hash, spread, local_day, time_zone, status, kind, source, created_at, completed_at, deleted_at) values
    ('00000000-0000-0000-0000-000000000006', 'u4', null, 'one', '2026-11-21', 'UTC', 'complete', 'daily', 'sealed', '2026-11-21T02:00:00Z', '2026-11-21T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000007', 'u4', null, 'one', '2026-11-26', 'UTC', 'complete', 'daily', 'sealed', '2026-11-26T02:00:00Z', '2026-11-26T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000008', 'u5', null, 'one', '2026-11-15', 'UTC', 'complete', 'daily', 'sealed', '2026-11-15T02:00:00Z', '2026-11-15T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000009', 'u5', null, 'one', '2026-11-26', 'UTC', 'complete', 'daily', 'sealed', '2026-11-26T02:00:00Z', '2026-11-26T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000010', 'u6', null, 'one', '2026-11-26', 'UTC', 'deleted',  'daily', 'sealed', '2026-11-26T02:00:00Z', '2026-11-26T02:01:00Z', '2026-11-26T05:00:00Z'),
    ('00000000-0000-0000-0000-000000000011', 'u6', null, 'one', '2026-11-27', 'UTC', 'complete', 'daily', 'sealed', '2026-11-27T02:00:00Z', '2026-11-27T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000012', null, 'g1', 'one', '2026-11-27', 'UTC', 'complete', 'daily', 'sealed', '2026-11-27T02:00:00Z', '2026-11-27T02:01:00Z', null),
    ('00000000-0000-0000-0000-000000000013', null, 'g2', 'one', '2026-11-27', 'UTC', 'picking',  'daily', 'sealed', '2026-11-27T02:00:00Z', null, null),
    ('00000000-0000-0000-0000-000000000014', 'u1', null, 'one', '2026-11-27', 'UTC', 'complete', 'own', 'own_deck', '2026-11-27T05:00:00Z', '2026-11-27T05:00:00Z', null)`;
  await db.$client`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, created_at, paid_at) values
    ('u1', 'ai', 'one', 'q', 'sgd', 700, 'ready', 'UTC', '2026-11-27', '2026-11-27T06:00:00Z', '2026-11-27T06:01:00Z'),
    ('u2', 'reader', 'one', 'q', 'sgd', 2000, 'queued', 'UTC', '2026-11-25', '2026-11-25T06:00:00Z', '2026-11-25T06:01:00Z'),
    ('u1', 'ai', 'one', 'q', 'sgd', 700, 'expired', 'UTC', '2026-11-27', '2026-11-27T07:00:00Z', null),
    ('u1', 'ai', 'one', 'q', 'sgd', 700, 'awaiting_payment', 'UTC', '2026-11-27', '2026-11-27T08:00:00Z', null),
    ('u2', 'ai', 'three', 'q', 'sgd', 900, 'refunded', 'UTC', '2026-11-27', '2026-11-27T09:00:00Z', '2026-11-27T09:01:00Z'),
    ('u3', 'ai', 'one', 'q', 'sgd', 700, 'refunding', 'UTC', '2026-11-24', '2026-11-24T09:00:00Z', '2026-11-24T09:01:00Z')`;
  await db.$client`insert into daily_count (day, name, n) values
    ('2026-11-27', 'share_image', 3), ('2026-11-24', 'share_image', 2), ('2026-11-10', 'share_image', 5), ('2026-11-27', 'data_download', 1), ('2026-11-26', 'reading_deleted', 1)`;
  await db.$client`insert into check_in (session_id, outcome, note, created_at) values
    ('00000000-0000-0000-0000-000000000003', 'fit', 'private', '2026-11-26T02:00:00Z'),
    ('00000000-0000-0000-0000-000000000005', 'skipped', null, '2026-11-26T03:00:00Z')`;
});
afterAll(async () => {
  await db.$client.end();
});

describe("getDashboard", () => {
  it("counts today (UTC) from aggregates", async () => {
    const d = await getDashboard(db, "today", now);
    expect(d).toEqual({
      readings: 5, readingsOne: 4, readingsThree: 1, readingsWithOracle: 0, readingsOracle: 0, signUps: 1, signUpsTwoStep: 1, activePeople: 3, checkInsAnswered: 0,
      comingBack: 1, guestDraws: 1, ownLogs: 1, shareImages: 3, paidBought: 1, paidAi: 1, paidReader: 0, paidRefunded: 1, downloads: 1, deleted: 0
    });
  });

  it("counts the last 7 days, and skipped check-ins aren't answers", async () => {
    const d = await getDashboard(db, "7d", now);
    expect(d).toEqual({
      readings: 9, readingsOne: 8, readingsThree: 1, readingsWithOracle: 0, readingsOracle: 0, signUps: 2, signUpsTwoStep: 1, activePeople: 5, checkInsAnswered: 1,
      comingBack: 2, guestDraws: 1, ownLogs: 1, shareImages: 5, paidBought: 2, paidAi: 1, paidReader: 1, paidRefunded: 2, downloads: 1, deleted: 1
    });
  });
});
