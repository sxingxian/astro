"use client";

import { useState } from "react";
import { StepUpDialog } from "../StepUpDialog";
import { LocalTime } from "../audit/LocalTime";
import { postJson } from "@/lib/client";
import { money } from "@/lib/money";

export interface OrderView {
  id: string;
  email: string;
  spread: "one" | "three";
  currency: string;
  amountMinor: number;
  stripeMode: "test" | "live";
  status: "awaiting_payment" | "expired" | "picking" | "writing" | "ready" | "refunding" | "refunded";
  refundReason: string | null;
  problem: { kind: string; at: string } | null;
  createdAt: string;
  paidAt: string | null;
  readyAt: string | null;
  refundedAt: string | null;
}

const REFUNDABLE = new Set(["picking", "writing", "ready"]);
const REASON: Record<string, string> = { checks_failed: "Didn't pass checks", no_service: "No AI service", unsafe_question: "Unsafe question", stuck: "Stuck", amount_mismatch: "Amount mismatch", manual: "By staff" };
const ERRORS: Record<string, string> = {
  not_refundable: "This order can't be refunded now. It may already be refunding.",
  queue_not_connected: "Refunds aren't connected yet. Add the astro-readings queue to astro-admin (Deployment guide §22).",
  forbidden: "Your role doesn't allow refunds."
};

export function OrdersTable({ orders: initial, statusLabels, canRefund }: { orders: OrderView[]; statusLabels: Record<string, string>; canRefund: boolean }) {
  const [orders, setOrders] = useState(initial);
  const [target, setTarget] = useState<OrderView | null>(null);
  const [reason, setReason] = useState("");

  async function refund(code: string): Promise<string | null> {
    if (!target) return null;
    if (reason.trim().length < 3) return "reason_short";
    const res = await postJson<{ order: OrderView | null }>("/api/orders/refund", { id: target.id, reason: reason.trim(), code });
    if (!res.ok) return res.data.error ?? "server_error";
    const updated = res.data.order;
    if (updated) setOrders((list) => list.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
    setTarget(null);
    setReason("");
    return null;
  }

  return (
    <section className="panel p-2" aria-label="Orders">
      <div className="overflow-x-auto">
        <table className="grid min-w-[820px]">
          <thead><tr><th scope="col">Ordered</th><th scope="col">Account</th><th scope="col">Reading</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap"><LocalTime iso={o.createdAt} /></td>
                <td>{o.email}</td>
                <td>{o.spread === "three" ? "Three pairs" : "One card"}</td>
                <td className="whitespace-nowrap">
                  {money(o.currency, o.amountMinor)}
                  {o.stripeMode === "test" ? <span className="ml-2 rounded-full border border-gold/40 px-2 py-0.5 text-xs text-gold">Test</span> : null}
                </td>
                <td>
                  {statusLabels[o.status] ?? o.status}
                  {o.refundReason ? <span className="block text-xs text-muted">{REASON[o.refundReason] ?? o.refundReason}</span> : null}
                  {o.problem ? <span className="block text-xs text-[#E2B96D]">Problem reported</span> : null}
                </td>
                <td className="text-right">
                  {canRefund && REFUNDABLE.has(o.status) ? <button type="button" className="btn" onClick={() => setTarget(o)}>Refund</button> : null}
                </td>
              </tr>
            ))}
            {orders.length === 0 ? <tr><td colSpan={6} className="text-muted">No orders match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <StepUpDialog
        open={target !== null}
        title="Refund this order"
        description={
          <div className="flex flex-col gap-3">
            <span>{target ? `Refund ${money(target.currency, target.amountMinor)} to ${target.email} in full? The owner is emailed.` : null}</span>
            <span className="field">
              <label htmlFor="refund-reason">Reason</label>
              <input id="refund-reason" className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
            </span>
          </div>
        }
        confirmLabel="Refund"
        onConfirm={refund}
        onCancel={() => { setTarget(null); setReason(""); }}
        messages={{ ...ERRORS, reason_short: "Give a short reason (3 characters or more)." }}
      />
    </section>
  );
}
