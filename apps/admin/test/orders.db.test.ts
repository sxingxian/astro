import { createDb } from "@astro/db";
import { resetAndMigrate } from "@astro/db/testing";
import type { Mail } from "@astro/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getOrder, listOrders, refundOrder, type OrderDeps } from "@/lib/orders";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is not set");
const db = createDb(url);
const owner = { id: "o1", role: "owner" as const, email: "owner@example.com" };
const admin = { id: "a1", role: "admin" as const, email: "admin@example.com" };
const mod = { id: "m1", role: "moderator" as const, email: "mod@example.com" };
const QUESTION = "Will the secret project work out";

const sent: unknown[] = [];
const mail: Mail[] = [];
const audits: { action: string; entityId?: string; summary: unknown }[] = [];
const deps: OrderDeps = { send: async (m) => void sent.push(m), sendMail: async (m) => void mail.push(m), audit: async (e) => void audits.push(e) };

async function order(status: string, minutesAgo: number): Promise<string> {
  const [r] = await db.$client<{ id: string }[]>`insert into paid_reading (user_id, spread, question, currency, amount_minor, status, draft, time_zone, local_day, created_at, paid_at)
    values ('u1', 'three', ${QUESTION}, 'sgd', 800, ${status}, ${JSON.stringify({ paragraphs: ["a private reading"], closing: "x" })}::jsonb, 'Asia/Singapore', '2026-11-29', now() - (${minutesAgo} || ' minutes')::interval, now()) returning id`;
  return r!.id;
}

let ready = "";
let refunded = "";
beforeAll(async () => {
  await resetAndMigrate(url);
  await db.$client`insert into "user" (id, name, email, email_verified) values ('o1', 'o', 'owner@example.com', true), ('a1', 'a', 'admin@example.com', true), ('m1', 'm', 'mod@example.com', true), ('u1', 'u', 'seeker@example.com', true), ('u2', 'v', 'other@example.com', true)`;
  await db.$client`insert into staff_role (user_id, role) values ('o1', 'owner'), ('a1', 'admin'), ('m1', 'moderator')`;
  ready = await order("ready", 1);
  refunded = await order("refunded", 2);
  for (let i = 0; i < 30; i++) await order("expired", 10 + i);
});
afterAll(async () => {
  await db.$client.end();
});

describe("orders", () => {
  it("lists orders for owner and admin, never with the question or reading", async () => {
    for (const who of [owner, admin]) {
      const page = await listOrders(db, who, {});
      expect(page.items).toHaveLength(25);
      expect(page.items[0]).toMatchObject({ id: ready, email: "seeker@example.com", status: "ready", amountMinor: 800, currency: "sgd" });
      expect(JSON.stringify(page)).not.toContain(QUESTION);
      expect(JSON.stringify(page)).not.toContain("private reading");
      const next = await listOrders(db, who, { cursor: page.nextCursor! });
      expect(next.items).toHaveLength(7);
      expect(next.nextCursor).toBeNull();
    }
    expect((await listOrders(db, owner, { status: "refunded" })).items.map((o) => o.id)).toEqual([refunded]);
    expect((await listOrders(db, owner, { email: "SEEKER@example.com" })).items).toHaveLength(25);
    expect((await listOrders(db, owner, { email: "other@example.com" })).items).toHaveLength(0);
    const one = await getOrder(db, admin, ready);
    expect(one?.id).toBe(ready);
    expect(JSON.stringify(one)).not.toContain(QUESTION);
  });

  it("refunds an order from the portal with a code, hands it to the app's queue, audits it and emails the owner", async () => {
    await refundOrder(db, deps, admin, ready, "Asked by email", new Date());
    expect((await getOrder(db, owner, ready))?.status).toBe("refunding");
    expect((await getOrder(db, owner, ready))?.refundReason).toBe("manual");
    expect(sent).toEqual([{ readingId: ready, step: "refund", tries: 0 }]);
    expect(audits).toEqual([expect.objectContaining({ action: "order.refund", entityId: ready, summary: { readingId: ready, amount: 800, currency: "sgd", reason: "Asked by email" } })]);
    expect(mail.map((m) => m.to)).toEqual(["owner@example.com"]);
    expect(mail[0]!.text).toContain("S$ 8.00");
    expect(mail[0]!.text).toContain("admin@example.com");

    // Already refunding or refunded: refused, and nothing is sent again.
    await expect(refundOrder(db, deps, owner, ready, "again", new Date())).rejects.toMatchObject({ status: 409 });
    await expect(refundOrder(db, deps, owner, refunded, "again", new Date())).rejects.toMatchObject({ status: 409 });
    expect(sent).toHaveLength(1);
  });

  it("marks an AI reading of an own-deck draw, and only that one", async () => {
    const [d] = await db.$client<{ id: string }[]>`insert into draw_session (user_id, spread, local_day, time_zone, status, kind, source, completed_at)
      values ('u1', 'three', '2026-11-30', 'Asia/Singapore', 'complete', 'own', 'own_deck', now()) returning id`;
    const [r] = await db.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, draw_session_id, paid_at)
      values ('u1', 'ai', 'three', ${QUESTION}, 'sgd', 800, 'ready', 'Asia/Singapore', '2026-11-30', ${d!.id}, now()) returning id`;
    expect(await getOrder(db, admin, r!.id)).toMatchObject({ kind: "ai", ownDeck: true });
    expect(await getOrder(db, admin, ready)).toMatchObject({ ownDeck: false });
  });

  it("refuses a moderator on both screens", async () => {
    await expect(listOrders(db, mod, {})).rejects.toMatchObject({ status: 403 });
    await expect(getOrder(db, mod, ready)).rejects.toMatchObject({ status: 403 });
    await expect(refundOrder(db, deps, mod, ready, "x", new Date())).rejects.toMatchObject({ status: 403 });
  });

  it("refunds a reader reading at any paid stage and shows who holds it, never the question", async () => {
    await db.$client`insert into "user" (id, name, email, email_verified) values ('rd1', 'r', 'rd1@example.com', true) on conflict do nothing`;
    await db.$client`insert into reader_profile (user_id, display_name, approved_at) values ('rd1', 'Luna', now()) on conflict do nothing`;
    const [r] = await db.$client<{ id: string }[]>`insert into paid_reading (user_id, kind, spread, question, currency, amount_minor, status, time_zone, local_day, reader_id, paid_at)
      values ('u1', 'reader', 'one', ${QUESTION}, 'sgd', 2000, 'claimed', 'Asia/Singapore', '2026-11-30', 'rd1', now()) returning id`;
    const row = await getOrder(db, admin, r!.id);
    expect(row).toMatchObject({ kind: "reader", readerName: "Luna", readerId: "rd1", status: "claimed" });
    expect(JSON.stringify(row)).not.toContain(QUESTION);
    await refundOrder(db, deps, admin, r!.id, "Reader unwell", new Date());
    expect((await getOrder(db, admin, r!.id))?.status).toBe("refunding");
  });
});
