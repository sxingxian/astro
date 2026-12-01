import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { listReviews, setCommentShown } from "@/lib/reviews";

// The portal's Reviews page (Plan 5 Part 3, mockup B7): moderate comments, never see who wrote a review.

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const mod = { id: "m1", role: "moderator" as const, email: "mod@example.com" };
const reader = { id: "r1", role: "reader" as const, email: "r@example.com" };
const audits: { action: string; entityId?: string | null; summary: unknown }[] = [];
const deps = { audit: async (e: { action: string; entityId?: string | null; summary: unknown }) => void audits.push(e) };
const ids: string[] = [];

beforeAll(async () => {
  await resetAndMigrate(url);
  await db.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('m1', 'm', 'mod@example.com', true), ('r1', 'r', 'r@example.com', true), ('u1', 'u', 'secret-writer@example.com', true)`;
  await db.$client`insert into staff_role (user_id, role) values ('o1', 'owner'), ('m1', 'moderator')`;
  await db.$client`insert into reader_profile (user_id, display_name, approved_at) values ('r1', 'Orla', now())`;
  for (const [stars, comment, reported] of [[5, "Lovely.", null], [2, "Rude to me.", "Not true, and unkind."]] as const) {
    const [r] = await db.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, reader_id) values ('u1', 'reader', 'one', 'q', 'sgd', 2000, 'ready', 'UTC', '2026-12-01', 'r1') returning id`;
    await db.$client`insert into reader_review (paid_reading_id, reader_id, user_id, stars, comment, report_note, created_at) values (${r!.id}, 'r1', 'u1', ${stars}, ${comment}, ${reported}, now() + make_interval(secs => ${ids.length}))`;
    if (reported) await db.$client`update reader_review set reported_at = now() where paid_reading_id = ${r!.id}`;
    ids.push(r!.id);
  }
});
beforeEach(() => {
  audits.length = 0;
});
afterAll(async () => {
  await db.$client.end();
});

describe("the Reviews page", () => {
  it("lists reviews newest first with the reader and any report, never who wrote them", async () => {
    const all = await listReviews(db, mod, "all");
    expect(all.map((r) => r.comment)).toEqual(["Rude to me.", "Lovely."]);
    expect(all[0]).toMatchObject({ readerName: "Orla", stars: 2, commentStatus: "shown", reportNote: "Not true, and unkind." });
    expect(JSON.stringify(all)).not.toMatch(/u1|secret-writer/);
    expect((await listReviews(db, mod, "reported")).map((r) => r.comment)).toEqual(["Rude to me."]);
    await expect(listReviews(db, reader as never, "all")).rejects.toMatchObject({ status: 403 });
  });

  it("removes and restores a comment, keeping the stars, and logs each", async () => {
    await setCommentShown(db, deps, mod, ids[1]!, false, new Date());
    expect((await listReviews(db, owner, "removed")).map((r) => [r.stars, r.comment])).toEqual([[2, "Rude to me."]]);
    expect(audits).toEqual([{ action: "review.remove_comment", entity: "reader_review", entityId: ids[1], summary: { readerId: "r1", stars: 2 } }]);
    await setCommentShown(db, deps, owner, ids[1]!, true, new Date());
    expect((await listReviews(db, owner, "removed"))).toEqual([]);
    expect(audits.at(-1)).toMatchObject({ action: "review.restore_comment", entityId: ids[1] });
    await expect(setCommentShown(db, deps, mod, "00000000-0000-0000-0000-000000000000", false, new Date())).rejects.toMatchObject({ status: 404 });
  });
});
