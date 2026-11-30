"use client";

import Link from "next/link";
import { formatDate } from "@astro/copy/dates";
import { useState } from "react";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import type { MonthRow } from "@/lib/earnings";
import { money } from "@/lib/money";

const ERRORS: Record<string, string> = { nothing_to_pay: "Nothing to pay for this reader up to this month.", forbidden: "Only the owner can mark payouts." };
const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.toISOString().slice(0, 7)}-01`;
};
const monthName = (m: string) => formatDate(`${m}T00:00:00Z`).slice(3);

/** One month's earnings per reader and currency, and "Mark paid" (owner, with a code and an optional note). */
export function EarningsClient({ month, rows: initial }: { month: string; rows: MonthRow[] }) {
  const [rows, setRows] = useState(initial);
  const [target, setTarget] = useState<MonthRow | null>(null);
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const readers = [...new Map(rows.map((r) => [r.readerId, r])).values()];

  async function pay(code: string): Promise<string | null> {
    if (!target) return null;
    const res = await postJson("/api/earnings/mark-paid", { readerId: target.readerId, month, note: note.trim(), code });
    if (!res.ok) return res.data.error ?? "server_error";
    setRows((list) => list.map((r) => (r.readerId === target.readerId && r.toPay > 0 ? { ...r, payout: { total: r.toPay, note: note.trim() || null, paidAt: new Date().toISOString() }, toPay: 0 } : r)));
    setNotice(`Marked paid. ${target.name ?? target.email} has been emailed.`);
    setTarget(null);
    setNote("");
    return null;
  }

  return (
    <div className="flex max-w-[1080px] flex-col gap-4">
      <nav aria-label="Month" className="flex items-center gap-3">
        <Link className="btn" href={`/earnings?month=${shift(month, -1)}`}>← {monthName(shift(month, -1))}</Link>
        <span className="font-semibold">{monthName(month)}</span>
        <Link className="btn" href={`/earnings?month=${shift(month, 1)}`}>{monthName(shift(month, 1))} →</Link>
      </nav>
      {notice ? <p role="status" className="m-0 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm">{notice}</p> : null}
      <section className="panel p-2" aria-label="Earnings">
        <div className="overflow-x-auto">
          <table className="grid min-w-[820px]">
            <thead><tr><th scope="col">Reader</th><th scope="col">Currency</th><th scope="col">Earned</th><th scope="col">Refunded</th><th scope="col">To pay (incl. earlier unpaid)</th><th scope="col">Paid</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.readerId}/${r.currency}`}>
                  <td>{r.name ?? r.email}</td>
                  <td className="text-haze">{r.currency.toUpperCase()}</td>
                  <td>{money(r.currency, r.earned)}</td>
                  <td className={r.reversed ? "text-[#E2B96D]" : "text-muted"}>{money(r.currency, r.reversed)}</td>
                  <td className={r.toPay < 0 ? "text-[#E2B96D]" : ""}>{money(r.currency, r.toPay)}{r.toPay < 0 ? <span className="block text-xs text-muted">Carries to next payout</span> : null}</td>
                  <td>{r.payout ? <>{money(r.currency, r.payout.total)}{r.payout.note ? <span className="block text-xs text-muted">{r.payout.note}</span> : null}</> : <span className="text-muted">Not yet</span>}</td>
                  <td className="text-right">{readers.includes(r) && rows.some((x) => x.readerId === r.readerId && x.toPay > 0) ? <button type="button" className="btn" onClick={() => setTarget(r)}>Mark paid</button> : null}</td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={7} className="text-muted">No earnings this month.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
      <StepUpDialog
        open={target !== null}
        title="Mark paid"
        description={
          <div className="flex flex-col gap-3">
            <span>{target ? `Mark ${monthName(month)} paid for ${target.name ?? target.email}: ${rows.filter((x) => x.readerId === target.readerId && x.toPay > 0).map((x) => money(x.currency, x.toPay)).join(" + ")}? They're emailed.` : null}</span>
            <span className="field">
              <label htmlFor="pay-note">Note (optional)</label>
              <input id="pay-note" className="input" maxLength={200} placeholder="PayNow ref …" value={note} onChange={(e) => setNote(e.target.value)} />
            </span>
          </div>
        }
        confirmLabel="Mark paid"
        onConfirm={pay}
        onCancel={() => { setTarget(null); setNote(""); }}
        messages={ERRORS}
      />
    </div>
  );
}
