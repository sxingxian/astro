"use client";

import { useState } from "react";
import { FormError } from "../FormError";
import { Modal } from "../Modal";
import { StepUpDialog } from "../StepUpDialog";
import { LocalTime } from "../audit/LocalTime";
import { postJson } from "@/lib/client";
import { money } from "@/lib/money";

/** What was bought: a tarot spread, an Oracle reading (spec 2026-12-20 §10), or a Zi Wei reading and its scope. */
const what = (o: { spread: "one" | "three" | "celtic" | null; service: "tarot" | "ziwei" | "oracle"; ziweiScope: "decade" | "year" | "question" | "chart" | "pair" | null }) =>
  o.service === "ziwei"
    ? `Zi Wei · ${o.ziweiScope === "decade" ? "decade" : o.ziweiScope === "year" ? "this year" : o.ziweiScope === "chart" ? "whole chart" : o.ziweiScope === "pair" ? "together (two charts)" : "a question"}`
    : o.service === "oracle"
      ? o.spread === "three" ? "Oracle · Oracle three" : "Oracle · One card"
      : o.spread === "three" ? "Three pairs" : o.spread === "celtic" ? "Celtic Cross" : "One card";

export interface OrderView {
  id: string;
  email: string;
  spread: "one" | "three" | "celtic" | null;
  service: "tarot" | "ziwei" | "oracle";
  ziweiScope: "decade" | "year" | "question" | "chart" | "pair" | null;
  currency: string;
  amountMinor: number;
  stripeMode: "test" | "live";
  status: string;
  refundReason: string | null;
  problem: { kind: string; at: string } | null;
  createdAt: string;
  paidAt: string | null;
  readyAt: string | null;
  refundedAt: string | null;
  kind: "ai" | "reader";
  readerName: string | null;
  readerId: string | null;
  /** An AI reading of a draw logged from the person's own deck. */
  ownDeck?: boolean;
  /** Has a guidance card: only readers who read oracle cards can take it. */
  guidance?: boolean;
  /** Each failed AI try: when, which step, which company and why. */
  failures?: { at: string; step: string; company: string; failure: string; error: string }[];
  held?: boolean;
  capturedAt?: string | null;
}

const REFUNDABLE = new Set(["picking", "writing", "ready", "offered", "queued", "claimed", "reader_picking", "checking", "follow_up", "answered"]);
/** Reader readings staff can give to a reader (or move to another). */
const ASSIGNABLE = new Set(["offered", "queued", "claimed", "reader_picking", "follow_up"]);
const REASON: Record<string, string> = { checks_failed: "Didn't pass checks", no_service: "No AI service", unsafe_question: "Unsafe question", stuck: "Stuck", amount_mismatch: "Amount mismatch", manual: "By staff", no_reader: "No reader in time", cancelled: "Cancelled while waiting", oracle_off: "Reader stopped reading oracle cards" };
const STEP: Record<string, string> = { write: "Writing", revise: "Rewriting", check_1: "First check", check_2: "Second check" };
const FAILURE: Record<string, string> = { timeout: "No answer in time", server: "Busy or down", quota: "Out of credit or today's allowance", auth: "Key or plan refused", unusable: "Reply not usable", other: "Failed" };
const ASSIGN_ERRORS: Record<string, string> = { not_a_reader: "That reader can't take requests now (role, guidelines or profile).", not_assignable: "This reading can't be assigned now.", tarot_only: "This reading has a guidance card. Choose a reader who reads oracle cards.", not_ziwei: "This is a Zi Wei reading. Choose a reader approved for Zi Wei.", forbidden: "Your role can't assign readings." };
const ERRORS: Record<string, string> = {
  not_refundable: "This order can't be refunded now. It may already be refunding.",
  queue_not_connected: "Refunds aren't connected yet. Add the astro-readings queue to astro-admin (Deployment guide §22).",
  forbidden: "Your role doesn't allow refunds."
};

export function OrdersTable({ orders: initial, statusLabels, canRefund, canAssign = false, readers = [] }: { orders: OrderView[]; statusLabels: Record<string, string>; canRefund: boolean; canAssign?: boolean; readers?: { id: string; name: string; readsOracle?: boolean; readsZiwei?: boolean }[] }) {
  const [orders, setOrders] = useState(initial);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [pick, setPick] = useState("");
  const [assignError, setAssignError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function assign(o: OrderView) {
    if (!pick) return;
    setBusy(true);
    setAssignError(null);
    const res = await postJson<{ order: OrderView | null }>("/api/orders/assign", { id: o.id, readerId: pick });
    setBusy(false);
    if (!res.ok) return setAssignError(ASSIGN_ERRORS[res.data.error ?? ""] ?? "Something went wrong. Try again.");
    const updated = res.data.order;
    if (updated) setOrders((list) => list.map((x) => (x.id === updated.id ? { ...x, ...updated } : x)));
    setAssigning(null);
    setPick("");
  }
  const current = orders.find((o) => o.id === assigning);
  const [why, setWhy] = useState<OrderView | null>(null);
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
        <table className="data-table stack sm:min-w-[960px]">
          <thead><tr><th scope="col">Ordered</th><th scope="col">Account</th><th scope="col">Reading</th><th scope="col">Reader</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td data-label="Ordered" className="whitespace-nowrap"><LocalTime iso={o.createdAt} /></td>
                <td data-label="Account">{o.email}</td>
                <td data-label="Reading">{o.kind === "reader" ? "Real reader · " : o.ownDeck ? "AI · own deck · " : ""}{what(o)}</td>
                <td data-label="Reader">
                  {o.kind === "reader" ? (o.readerName ?? <span className="text-muted">Not taken</span>) : <span className="text-muted">AI</span>}
                </td>
                <td data-label="Amount" className="whitespace-nowrap">
                  {money(o.currency, o.amountMinor)}
                  {o.stripeMode === "test" ? <span className="ml-2 rounded-full border border-accent/40 px-2 py-0.5 text-xs text-accent">Test</span> : null}
                </td>
                <td data-label="Status">
                  {statusLabels[o.status] ?? o.status}
                  {o.refundReason ? <span className="block text-xs text-muted">{REASON[o.refundReason] ?? o.refundReason}</span> : null}
                  {o.problem ? <span className="block text-xs text-[#E2B96D]">Problem reported</span> : null}
                  {o.held && !o.capturedAt ? <span className="block text-xs text-muted">{o.status === "refunded" ? "Not charged: hold let go" : "Card held, charged on delivery"}</span> : null}
                  {o.failures?.length ? (
                    <button type="button" className="block mt-1 text-xs text-accent underline underline-offset-2" onClick={() => setWhy(o)}>
                      {o.failures.length === 1 ? "1 failed AI try" : `${o.failures.length} failed AI tries`}
                    </button>
                  ) : null}
                </td>
                <td className="actions text-right">
                  <span className="flex justify-end gap-2">
                    {canAssign && o.kind === "reader" && ASSIGNABLE.has(o.status) ? (
                      <button type="button" className="btn" onClick={() => { setAssigning(o.id); setPick(""); setAssignError(null); }}>{o.readerId ? "Reassign" : "Assign"}</button>
                    ) : null}
                    {canRefund && REFUNDABLE.has(o.status) ? <button type="button" className="btn" onClick={() => setTarget(o)}>Refund</button> : null}
                  </span>
                </td>
              </tr>
            ))}
            {orders.length === 0 ? <tr><td colSpan={7} className="text-muted">No orders match.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <Modal open={current !== undefined} title={current?.readerId ? "Reassign a reader" : "Assign a reader"} onClose={() => { setAssigning(null); setAssignError(null); }}>
        {current ? (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void assign(current); }}>
            <p className="m-0 text-sm text-haze leading-relaxed">{current.email} · {what(current)}{current.readerName ? ` · now with ${current.readerName}` : ""}</p>
            <div className="field">
              <label htmlFor="assign-reader">Reader</label>
              <select id="assign-reader" className="input" required value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Choose a reader</option>
                {readers.filter((r) => r.id !== current.readerId).map((r) => {
                  const tarotOnly = (Boolean(current.guidance) || current.service === "oracle") && !r.readsOracle;
                  const noZiwei = current.service === "ziwei" && !r.readsZiwei;
                  return <option key={r.id} value={r.id} disabled={tarotOnly || noZiwei}>{noZiwei ? `${r.name} (not approved for Zi Wei)` : tarotOnly ? `${r.name} (reads tarot only)` : r.name}</option>;
                })}
              </select>
            </div>
            <FormError message={assignError} />
            <div className="flex gap-2">
              <button type="submit" className="btn btn-primary" disabled={!pick || busy}>{current.readerId ? "Reassign" : "Assign"}</button>
              <button type="button" className="btn" onClick={() => { setAssigning(null); setAssignError(null); }}>Cancel</button>
            </div>
          </form>
        ) : null}
      </Modal>
      <Modal open={why !== null} title="Failed AI tries" onClose={() => setWhy(null)}>
        {why ? (
          <div className="flex flex-col gap-4">
            <p className="m-0 text-sm text-haze leading-relaxed">Each try that failed on this reading, oldest first. A reading is refunded after three failed tries at one step, or when no service is left to try.</p>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {why.failures?.map((f, i) => (
                <li key={i} className="rounded-[10px] border border-white/10 p-3 text-sm">
                  <span className="block font-medium">{FAILURE[f.failure] ?? f.failure} · {f.company}</span>
                  <span className="block text-xs text-muted">{STEP[f.step] ?? f.step} · <LocalTime iso={f.at} /></span>
                  <span className="mt-1 block break-words font-mono text-xs text-haze">{f.error}</span>
                </li>
              ))}
            </ol>
            <p className="m-0 text-xs text-muted">To see whether a service works now, test it in AI settings.</p>
          </div>
        ) : null}
      </Modal>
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
