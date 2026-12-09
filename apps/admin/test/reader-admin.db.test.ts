import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import type { Mail } from "@astro/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { markPaid, monthEarnings } from "@/lib/earnings";
import { approveProfile, listReaders, setLock, setZiweiApproval } from "@/lib/reader-admin";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const root = createDb(url);
const db = createDb(url.replace("migrator:migrator", "astro_admin:astro_admin"));
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const admin = { id: "a1", role: "admin" as const, email: "admin@example.com" };
const mail: Mail[] = [];
const audits: { action: string; summary: unknown }[] = [];
const deps = { sendMail: async (m: Mail) => void mail.push(m), audit: async (e: { action: string; summary: unknown }) => void audits.push(e) };
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; code?: string }) => `${e.status} ${e.code}`);

let n = 0;
async function reader(profile: Record<string, unknown> = {}) {
  const id = `r${++n}`;
  await root.$client`insert into "user" (id, name, email, email_verified) values (${id}, 'R', ${`${id}@example.com`}, true)`;
  await root.$client`insert into reader_role (user_id, granted_by) values (${id}, 'o1')`;
  await root.$client`insert into reader_profile (user_id, display_name, bio, focus, pending_display_name, pending_bio, pending_focus, approved_at)
    values (${id}, ${(profile.name as string) ?? null}, ${(profile.bio as string) ?? null}, ${(profile.focus as string[]) ?? []}, ${(profile.pendingName as string) ?? null}, ${(profile.pendingBio as string) ?? null}, ${(profile.pendingFocus as string[]) ?? null}, ${(profile.approved as string) ?? null})`;
  return id;
}
async function line(readerId: string, amount: number, month: string, currency = "sgd", kind = "earned") {
  await root.$client`insert into reader_earning (reader_id, currency, amount_minor, kind, month) values (${readerId}, ${currency}, ${amount}, ${kind}, ${month})`;
}

beforeAll(async () => {
  await resetAndMigrate(url);
  await root.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('a1', 'a', 'admin@example.com', true)`;
  await root.$client`insert into staff_role (user_id, role) values ('o1', 'owner'), ('a1', 'admin')`;
});
beforeEach(() => {
  mail.length = 0;
  audits.length = 0;
});
afterAll(async () => {
  await root.$client.end();
  await db.$client.end();
});

describe("reader profiles", () => {
  it("lets only the owner approve profiles, lock checks and mark payouts", async () => {
    const r = await reader({ pendingName: "Luna", pendingBio: "Kind and plain.", pendingFocus: ["love"] });
    expect(await code(approveProfile(db, deps, admin, r, "approve"))).toBe("403 forbidden");
    expect(await code(setLock(db, deps, admin, r, false))).toBe("403 forbidden");
    expect(await code(markPaid(db, deps, admin, r, "2026-11-01", ""))).toBe("403 forbidden");
    await approveProfile(db, deps, owner, r, "approve");
    const [p] = await root.$client<{ display_name: string; bio: string; focus: string[]; pending_display_name: string | null; approved_at: string | null; approved_by: string }[]>`select display_name, bio, focus, pending_display_name, approved_at, approved_by from reader_profile where user_id = ${r}`;
    expect(p).toMatchObject({ display_name: "Luna", bio: "Kind and plain.", focus: ["love"], pending_display_name: null, approved_by: "o1" });
    expect(p!.approved_at).not.toBeNull();
    expect(audits).toEqual([expect.objectContaining({ action: "reader.approve", summary: { readerId: r, decision: "approve" } })]);
    expect(await code(approveProfile(db, deps, owner, r, "approve"))).toBe("409 nothing_pending");
    await setLock(db, deps, owner, r, false);
    expect((await root.$client<{ check_locked: boolean }[]>`select check_locked from reader_profile where user_id = ${r}`)[0]!.check_locked).toBe(false);
    expect(audits[1]).toMatchObject({ action: "reader.lock", summary: { readerId: r, locked: false } });
  });

  it("lets the owner or an admin approve and remove Zi Wei, only once the reader asked, audit-logged", async () => {
    const r = await reader({ name: "Wen", approved: "2026-11-01T00:00:00Z" });
    const moderator = { id: "m1", role: "moderator" as const, email: "m@example.com" };
    expect(await code(setZiweiApproval(db, deps, admin, r, true))).toBe("409 nothing_pending");
    await root.$client`update reader_profile set reads_ziwei = true where user_id = ${r}`;
    expect(await code(setZiweiApproval(db, deps, moderator, r, true))).toBe("403 forbidden");
    expect((await listReaders(db, admin)).find((x) => x.userId === r)?.ziwei).toBe("waiting");
    await setZiweiApproval(db, deps, admin, r, true);
    const [p] = await root.$client<{ ziwei_approved_at: string | null; ziwei_approved_by: string }[]>`select ziwei_approved_at, ziwei_approved_by from reader_profile where user_id = ${r}`;
    expect(p!.ziwei_approved_at).not.toBeNull();
    expect(p!.ziwei_approved_by).toBe("a1");
    expect((await listReaders(db, owner)).find((x) => x.userId === r)?.ziwei).toBe("approved");
    expect(await code(setZiweiApproval(db, deps, owner, r, true))).toBe("409 nothing_pending");
    await setZiweiApproval(db, deps, owner, r, false);
    expect((await listReaders(db, owner)).find((x) => x.userId === r)?.ziwei).toBe("waiting");
    expect(audits.map((a) => a.action)).toEqual(["reader.ziwei_approve", "reader.ziwei_remove"]);
    // An approval needs the reader's own ask: the database refuses one without it.
    await root.$client`update reader_profile set reads_ziwei = false where user_id = ${r}`;
    await expect(root.$client`update reader_profile set ziwei_approved_at = now() where user_id = ${r}`).rejects.toThrow(/reader_profile_ziwei_check/);
  });

  it("sends a change back, keeping what people see", async () => {
    const r = await reader({ name: "Sol", bio: "Old bio", approved: "2026-11-01T00:00:00Z", pendingName: "Sol Star", pendingBio: "New bio" });
    await approveProfile(db, deps, owner, r, "send_back");
    const [p] = await root.$client<{ display_name: string; bio: string; pending_display_name: string | null; pending_bio: string | null }[]>`select display_name, bio, pending_display_name, pending_bio from reader_profile where user_id = ${r}`;
    expect(p).toEqual({ display_name: "Sol", bio: "Old bio", pending_display_name: null, pending_bio: null });
  });

  it("lists readers for owner and admin, with what's waiting and what they hold", async () => {
    const r = await reader({ name: "Nova", approved: "2026-11-01T00:00:00Z", pendingBio: "Updated" });
    await root.$client`insert into "user" (id, name, email, email_verified) values ('p1', 'P', 'p1@example.com', true) on conflict do nothing`;
    await root.$client`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, reader_id)
      values ('p1', 'reader', 'one', 'A private question', 'sgd', 2000, 'claimed', 'live', 'Asia/Singapore', '2026-11-30', ${r})`;
    const list = await listReaders(db, admin);
    const row = list.find((x) => x.userId === r)!;
    expect(row).toMatchObject({ displayName: "Nova", approved: true, pending: { bio: "Updated" }, holding: 1, email: `${r}@example.com` });
    expect(JSON.stringify(list)).not.toContain("A private question");
  });
});

describe("earnings", () => {
  it("totals each reader's month per currency, net of reversals, and marks it paid once", async () => {
    const r = await reader({ name: "Ash", approved: "2026-11-01T00:00:00Z" });
    await line(r, 420, "2026-11-01");
    await line(r, 210, "2026-11-01");
    await line(r, -210, "2026-11-01", "sgd", "reversed");
    await line(r, 300, "2026-11-01", "usd");
    await line(r, 999, "2026-12-01");
    const nov = (await monthEarnings(db, owner, "2026-11-01")).filter((x) => x.readerId === r);
    expect(nov).toEqual([
      expect.objectContaining({ currency: "sgd", earned: 630, reversed: -210, readings: 2, toPay: 420, payout: null }),
      expect.objectContaining({ currency: "usd", earned: 300, reversed: 0, toPay: 300, payout: null })
    ]);
    await markPaid(db, deps, owner, r, "2026-11-01", "PayNow ref 123");
    expect(audits.map((a) => a.summary)).toEqual([
      { readerId: r, month: "2026-11-01", currency: "sgd", total: 420 },
      { readerId: r, month: "2026-11-01", currency: "usd", total: 300 }
    ]);
    expect(mail.map((m) => m.to)).toEqual([`${r}@example.com`]);
    expect(mail[0]!.text).toContain("Nov 2026");
    const after = (await monthEarnings(db, owner, "2026-11-01")).filter((x) => x.readerId === r);
    expect(after[0]).toMatchObject({ toPay: 0, payout: { total: 420, note: "PayNow ref 123" } });
    expect(await code(markPaid(db, deps, owner, r, "2026-11-01", ""))).toBe("409 nothing_to_pay");
    expect((await monthEarnings(db, owner, "2026-12-01")).find((x) => x.readerId === r)).toMatchObject({ toPay: 999 });
  });

  it("carries a month that came to less than nothing into the next payout", async () => {
    const r = await reader({ name: "Wren", approved: "2026-11-01T00:00:00Z" });
    await line(r, -300, "2026-11-01", "sgd", "reversed");
    expect(await code(markPaid(db, deps, owner, r, "2026-11-01", ""))).toBe("409 nothing_to_pay");
    await line(r, 500, "2026-12-01");
    expect((await monthEarnings(db, owner, "2026-12-01")).find((x) => x.readerId === r)).toMatchObject({ earned: 500, toPay: 200 });
    await markPaid(db, deps, owner, r, "2026-12-01", "");
    const [left] = await root.$client<{ n: number }[]>`select count(*)::int as n from reader_earning where reader_id = ${r} and payout_id is null`;
    expect(left!.n).toBe(0);
  });
});
