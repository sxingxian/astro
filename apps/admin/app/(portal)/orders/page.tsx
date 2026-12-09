import { schema } from "@astro/db";
import { can } from "@astro/server";
import Link from "next/link";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { OrdersTable } from "@/components/orders/OrdersTable";
import { getDb } from "@/lib/db";
import { listOrders, type OrderRow } from "@/lib/orders";
import { listReaders } from "@/lib/reader-admin";
import { pageStaff } from "@/lib/page";

export const metadata = { title: "Orders and refunds" };
export const dynamic = "force-dynamic";

const STATUS: Record<OrderRow["status"], string> = { awaiting_payment: "Not paid", expired: "Checkout closed", picking: "Picking cards", writing: "Being written", ready: "Delivered", refunding: "Refunding", refunded: "Refunded", offered: "Offered to a reader", queued: "Waiting for a reader", claimed: "With a reader", reader_picking: "Reader picking cards", checking: "Being checked", follow_up: "Follow-up asked", answered: "Answered" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 254) || undefined;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await pageStaff("orders.view");
  if (!staff) return <NoAccess />;
  const q = await searchParams;
  const status = (schema.PAID_STATUSES as readonly string[]).includes(one(q.status) ?? "") ? (one(q.status) as OrderRow["status"]) : undefined;
  const email = one(q.email)?.trim() || undefined;
  const cursor = one(q.cursor);
  const { items, nextCursor } = await listOrders(getDb(), staff, { status, email, cursor });
  // Readers who can take a request now: role, approved profile (the database rechecks guidelines on assign).
  const readers = can(staff.role, "orders.assign") ? (await listReaders(getDb(), staff)).filter((r) => r.approved).map((r) => ({ id: r.userId, name: r.displayName ?? r.email, readsOracle: r.readsOracle, readsZiwei: r.ziwei === "approved" })) : [];
  const next = new URLSearchParams({ ...(status ? { status } : {}), ...(email ? { email } : {}), ...(nextCursor ? { cursor: nextCursor } : {}) });
  return (
    <>
      <PageHeader title="Orders and refunds" lede="Paid readings, newest first. Questions and readings are never shown here." />
      <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filter orders">
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="input">
            <option value="">All</option>
            {schema.PAID_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="email">Exact email</label>
          <input id="email" name="email" type="email" defaultValue={email ?? ""} className="input" />
        </div>
        <button type="submit" className="btn">Filter</button>
      </form>
      <OrdersTable orders={items.map((o) => ({ ...o, createdAt: o.createdAt.toISOString(), paidAt: o.paidAt?.toISOString() ?? null, readyAt: o.readyAt?.toISOString() ?? null, refundedAt: o.refundedAt?.toISOString() ?? null, capturedAt: o.capturedAt?.toISOString() ?? null }))} statusLabels={STATUS} canRefund={can(staff.role, "orders.refund")} canAssign={can(staff.role, "orders.assign")} readers={readers} />
      <span className="text-[13px] text-muted">
        Showing {items.length} {items.length === 1 ? "order" : "orders"}
        {nextCursor ? <> · <Link prefetch={false} href={`/orders?${next.toString()}`}>Older orders</Link></> : null}
      </span>
    </>
  );
}
