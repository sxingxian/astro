import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import type { Mail } from "@astro/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assignReading, type AssignDeps } from "@/lib/assign";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const root = createDb(url);
// The portal's own database login, so the grants are tested too.
const db = createDb(url.replace("migrator:migrator", "astro_admin:astro_admin"));
const H = 3_600_000;
const NOW = new Date("2026-11-30T02:00:00Z");
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const admin = { id: "a1", role: "admin" as const, email: "admin@example.com" };
const mod = { id: "m1", role: "moderator" as const, email: "mod@example.com" };
const QUESTION = "A private question";

const mail: Mail[] = [];
const audits: { action: string; summary: unknown }[] = [];
const deps: AssignDeps = { sendMail: async (m) => void mail.push(m), audit: async (e) => void audits.push(e), appUrl: "https://app.test" };

let n = 0;
async function reader(name: string, { accepted = true, approved = true } = {}) {
  const id = `r${++n}`;
  await root.$client`insert into "user" (id, name, email, email_verified) values (${id}, ${name}, ${`${id}@example.com`}, true)`;
  await root.$client`insert into reader_role (user_id, granted_by) values (${id}, 'o1')`;
  if (accepted) await root.$client`insert into guideline_acceptance (user_id, version) values (${id}, 0)`;
  await root.$client`insert into reader_profile (user_id, display_name, approved_at) values (${id}, ${name}, ${approved ? NOW.toISOString() : null})`;
  return id;
}
async function reading(status: string, { readerId = null as string | null, pickedBy = "person", deadlineHours = 48 } = {}) {
  const [r] = await root.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, reader_id, deadline_at)
    values ('u1', 'reader', 'one', ${QUESTION}, 'sgd', 2000, ${status}, 'live', 'Asia/Singapore', '2026-11-30', ${pickedBy}, ${readerId}, ${new Date(NOW.getTime() + deadlineHours * H).toISOString()}) returning id`;
  return r!.id;
}
const row = async (id: string) => (await root.$client<{ status: string; reader_id: string | null; hold_until: Date | null }[]>`select status, reader_id, hold_until from paid_reading where id = ${id}`)[0]!;
const code = (p: Promise<unknown>) => p.then(() => 200, (e: { status?: number; message?: string }) => `${e.status} ${e.message}`);

beforeAll(async () => {
  await resetAndMigrate(url);
  await root.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('a1', 'a', 'admin@example.com', true), ('m1', 'm', 'mod@example.com', true), ('u1', 'Mei Lin', 'seeker@example.com', true)`;
  await root.$client`insert into staff_role (user_id, role) values ('o1', 'owner'), ('a1', 'admin'), ('m1', 'moderator')`;
});
beforeEach(() => {
  mail.length = 0;
  audits.length = 0;
});
afterAll(async () => {
  await root.$client.end();
  await db.$client.end();
});

describe("assigning a reader reading", () => {
  it("lets an admin assign with the hold reset, and refuses a non-reader", async () => {
    const luna = await reader("Luna");
    const id = await reading("queued");
    await assignReading(db, deps, admin, id, luna, NOW);
    const r = await row(id);
    expect(r).toMatchObject({ status: "claimed", reader_id: luna });
    expect(new Date(r.hold_until!).getTime()).toBe(NOW.getTime() + 24 * H);
    expect(audits).toEqual([expect.objectContaining({ action: "order.assign", summary: { readingId: id, readerId: luna } })]);
    expect(mail.map((m) => m.to)).toEqual([`${luna}@example.com`]);
    expect(mail[0]!.text).toContain("Mei");
    expect(mail[0]!.text).not.toContain(QUESTION);
    expect(mail[0]!.text).not.toContain("seeker@");

    expect(await code(assignReading(db, deps, admin, await reading("queued"), "u1", NOW))).toBe("422 not_a_reader");
    expect(await code(assignReading(db, deps, admin, await reading("queued"), await reader("Fresh", { accepted: false }), NOW))).toBe("422 not_a_reader");
    expect(await code(assignReading(db, deps, admin, await reading("queued"), await reader("Draft", { approved: false }), NOW))).toBe("422 not_a_reader");
    expect(await code(assignReading(db, deps, mod, await reading("queued"), luna, NOW))).toBe("403 forbidden");
  });

  it("reassigns from one reader to another, telling both, within the deadline", async () => {
    const a = await reader("Ana");
    const b = await reader("Bea");
    const id = await reading("claimed", { readerId: a, deadlineHours: 3 });
    await assignReading(db, deps, owner, id, b, NOW);
    const r = await row(id);
    expect(r).toMatchObject({ status: "claimed", reader_id: b });
    expect(new Date(r.hold_until!).getTime()).toBe(NOW.getTime() + 3 * H);
    expect(mail.map((m) => m.to).sort()).toEqual([`${a}@example.com`, `${b}@example.com`].sort());
    expect(mail.find((m) => m.to === `${a}@example.com`)!.subject).toBe("A reading was moved to another reader");
  });

  it("starts a reader-picks reading without cards in reader_picking, and refuses finished readings", async () => {
    const luna = await reader("Lu");
    const id = await reading("queued", { pickedBy: "reader" });
    await assignReading(db, deps, admin, id, luna, NOW);
    expect((await row(id)).status).toBe("reader_picking");
    // A draw a previous reader left half done still needs picking.
    const half = await reading("queued", { pickedBy: "reader" });
    const [ds] = await root.$client<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind) values ('u1', 'one', '2026-11-30', 'Asia/Singapore', 'picking', 'paid') returning id`;
    await root.$client`update paid_reading set draw_session_id = ${ds!.id} where id = ${half}`;
    await assignReading(db, deps, admin, half, luna, NOW);
    expect((await row(half)).status).toBe("reader_picking");
    for (const s of ["ready", "refunding", "picking", "checking"]) expect(await code(assignReading(db, deps, admin, await reading(s), luna, NOW))).toBe("409 not_assignable");
  });

  it("assigns a follow-up nobody answered, with a fresh hold", async () => {
    const luna = await reader("Fu");
    const [r] = await root.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, follow_up_question, misses)
      values ('u1', 'reader', 'one', ${QUESTION}, 'sgd', 2000, 'follow_up', 'live', 'Asia/Singapore', '2026-11-30', 'And then?', 2) returning id`;
    await assignReading(db, deps, owner, r!.id, luna, NOW);
    const after = await row(r!.id);
    expect(after).toMatchObject({ status: "follow_up", reader_id: luna });
    expect(new Date(after.hold_until!).getTime()).toBe(NOW.getTime() + 24 * H);
  });

  it("gives a reading with a guidance card only to a reader who reads oracle cards (spec 2026-12-09 §6.4)", async () => {
    const tarot = await reader("Tarot");
    const oracle = await reader("Oracle");
    await root.$client`update reader_profile set reads_oracle = true where user_id = ${oracle}`;
    const id = await reading("queued");
    const order = Array.from({ length: 52 }, (_, i) => `oracle-${i}`);
    await root.$client`insert into guidance_card (paid_reading_id, role, source, "order", salt, fingerprint, pick, picked_at) values (${id}, null, 'sealed', ${order}, ${"s".repeat(32)}, ${"f".repeat(32)}, 0, now())`;
    expect(await code(assignReading(db, deps, admin, id, tarot, NOW))).toBe("422 tarot_only");
    await assignReading(db, deps, admin, id, oracle, NOW);
    expect((await row(id)).reader_id).toBe(oracle);
  });

  it("gives a Zi Wei reading only to a reader approved for Zi Wei, and emails its number, never the name (Part D2)", async () => {
    const plain = await reader("Plain");
    const zw = await reader("Wen");
    await root.$client`update reader_profile set reads_ziwei = true, ziwei_approved_at = now() where user_id = ${zw}`;
    const [r] = await root.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, service, ziwei_scope, ziwei_sealed, spread, question, currency, amount_minor, status, stripe_mode, time_zone, local_day, picked_by, deadline_at)
      values ('u1', 'reader', 'ziwei', 'decade', ${new Uint8Array(40)}, null, '', 'sgd', 6800, 'queued', 'live', 'Asia/Singapore', '2026-11-30', 'person', ${new Date(NOW.getTime() + 72 * H).toISOString()}) returning id`;
    const id = r!.id;
    expect(await code(assignReading(db, deps, admin, id, plain, NOW))).toBe("422 not_ziwei");
    await assignReading(db, deps, admin, id, zw, NOW);
    expect(await row(id)).toMatchObject({ status: "claimed", reader_id: zw });
    const m = mail.at(-1)!;
    expect(m.text).toContain(`ZW-${id.replace(/-/g, "").slice(0, 4).toUpperCase()}`);
    expect(m.text).toContain("Zi Wei Dou Shu");
    expect(m.text).not.toContain("Mei");
  });
});
