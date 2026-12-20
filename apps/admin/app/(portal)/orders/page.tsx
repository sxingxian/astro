import { schema } from "@astro/db";
import { can } from "@astro/server";
import Link from "next/link";
import { NoAccess } from "@/components/NoAccess";
import { PageHeader } from "@/components/PageHeader";
import { LocalTime } from "@/components/audit/LocalTime";
import { OrdersTable } from "@/components/orders/OrdersTable";
import { getDb } from "@/lib/db";
import { listOrders, listPasses, type OrderRow, type PassRow } from "@/lib/orders";
import { money } from "@/lib/money";
import { listReaders } from "@/lib/reader-admin";
import { pageStaff } from "@/lib/page";

export const metadata = { title: "Orders and refunds" };
export const dynamic = "force-dynamic";

const STATUS: Record<OrderRow["status"], string> = { awaiting_payment: "Not paid", expired: "Checkout closed", picking: "Picking cards", writing: "Being written", ready: "Delivered", refunding: "Refunding", refunded: "Refunded", offered: "Offered to a reader", queued: "Waiting for a reader", claimed: "With a reader", reader_picking: "Reader picking cards", checking: "Being checked", follow_up: "Follow-up asked", answered: "Answered" };
const PASS_STATUS: Record<PassRow["status"], string> = { awaiting_payment: "Not paid", expired: "Checkout closed", paid: "Paid", refunding: "Refunding", refunded: "Refunded" };
/** Stripe's page for the payment, where a refund is made (a full refund ends the pass). */
const stripeLink = (p: PassRow) => `https://dashboard.stripe.com/${p.stripeMode === "test" ? "test/" : ""}payments/${encodeURIComponent(p.paymentIntent ?? "")}`;
const SERVICES = [
  { value: "tarot", label: "Tarot" },
  { value: "oracle", label: "Oracle" },
  { value: "ziwei", label: "Zi Wei" }
] as const;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 254) || undefined;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const staff = await pageStaff("orders.view");
  if (!staff) return <NoAccess />;
  const q = await searchParams;
  const status = (schema.PAID_STATUSES as readonly string[]).includes(one(q.status) ?? "") ? (one(q.status) as OrderRow["status"]) : undefined;
  const email = one(q.email)?.trim() || undefined;
  const service = SERVICES.find((s) => s.value === one(q.service))?.value;
  const cursor = one(q.cursor);
  const [{ items, nextCursor }, passes] = await Promise.all([listOrders(getDb(), staff, { status, service, email, cursor }), cursor ? Promise.resolve([]) : listPasses(getDb(), staff, { email })]);
  // Readers who can take a request now: role, approved profile (the database rechecks guidelines on assign).
  const readers = can(staff.role, "orders.assign") ? (await listReaders(getDb(), staff)).filter((r) => r.approved).map((r) => ({ id: r.userId, name: r.displayName ?? r.email, readsOracle: r.readsOracle, readsZiwei: r.ziwei === "approved" })) : [];
  const next = new URLSearchParams({ ...(status ? { status } : {}), ...(service ? { service } : {}), ...(email ? { email } : {}), ...(nextCursor ? { cursor: nextCursor } : {}) });
  return (
    <>
      <PageHeader title="Orders and refunds" lede="Paid readings and Daily passes, newest first. Questions and readings are never shown here." />
      <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Filter orders">
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="input">
            <option value="">All</option>
            {schema.PAID_STATUSES.map((s) => <option key={s} value={s}>{STATUS[s]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="service">Service</label>
          <select id="service" name="service" defaultValue={service ?? ""} className="input">
            <option value="">All</option>
            {SERVICES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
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
      {cursor ? null : (
        <section className="panel flex flex-col gap-3 p-5" aria-labelledby="passes-h">
          <div className="flex flex-col gap-1">
            <h2 id="passes-h" className="m-0 text-base font-semibold">Daily passes</h2>
            <p className="m-0 text-sm text-haze">The 25 newest paid passes{email ? ` for ${email}` : ""}. To refund one, open it in Stripe and refund the full amount: the pass ends when Stripe confirms. A partial refund leaves it running.</p>
          </div>
          {passes.length ? (
            <div className="overflow-x-auto">
              <table className="data-table stack sm:min-w-[720px]">
                <thead><tr><th scope="col">Bought</th><th scope="col">Account</th><th scope="col">Pass</th><th scope="col">Amount</th><th scope="col">Days</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Stripe</span></th></tr></thead>
                <tbody>
                  {passes.map((p) => (
                    <tr key={p.id}>
                      <td data-label="Bought" className="whitespace-nowrap"><LocalTime iso={p.createdAt.toISOString()} /></td>
                      <td data-label="Account" className="break-all">{p.email}</td>
                      <td data-label="Pass">{p.days} days</td>
                      <td data-label="Amount">{money(p.currency, p.amountMinor)}{p.stripeMode === "test" ? <span className="text-muted"> · test</span> : null}</td>
                      <td data-label="Days" className="text-haze">{p.startsOn && p.endsOn ? `${p.startsOn} to ${p.endsOn}` : "—"}</td>
                      <td data-label="Status">{PASS_STATUS[p.status]}</td>
                      <td data-label="Stripe">{p.paymentIntent ? <a href={stripeLink(p)} target="_blank" rel="noopener noreferrer">Open in Stripe</a> : null}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="m-0 text-sm text-muted">No paid passes{email ? " for this email" : ""} yet.</p>
          )}
        </section>
      )}
    </>
  );
}
