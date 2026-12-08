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
export function EarningsClient({ month, current, rows: initial }: { month: string; current: string; rows: MonthRow[] }) {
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

  // Totals per currency, so S$ and US$ are never added together.
  const total = (pick: (r: MonthRow) => number) => {
    const by = ["sgd", "usd"].map((c) => [c, rows.filter((r) => r.currency === c).reduce((n, r) => n + pick(r), 0)] as const).filter(([c]) => rows.some((r) => r.currency === c));
    return by.map(([c, n]) => money(c, n)).join(" · ");
  };
  const later = shift(month, 1);
  const arrow = "flex size-9 items-center justify-center rounded-full";
  const chevron = (d: string) => <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

  return (
    <div className="flex max-w-[1080px] flex-col gap-4">
      <nav aria-label="Month" className="flex items-center gap-1 self-start rounded-full border border-white/10 p-0.5">
        <Link prefetch={false} className={`${arrow} hover:bg-white/5`} href={`/earnings?month=${shift(month, -1)}`} aria-label={`Earlier: ${monthName(shift(month, -1))}`}>{chevron("M15 5l-7 7 7 7")}</Link>
        <span className="min-w-[88px] text-center text-sm font-semibold whitespace-nowrap">{monthName(month)}</span>
        {/* No months ahead of this one: nothing can be earned there yet. */}
        {later <= current ? (
          <Link prefetch={false} className={`${arrow} hover:bg-white/5`} href={`/earnings?month=${later}`} aria-label={`Later: ${monthName(later)}`}>{chevron("M9 5l7 7-7 7")}</Link>
        ) : (
          <span className={`${arrow} text-muted opacity-40`} aria-hidden="true">{chevron("M9 5l7 7-7 7")}</span>
        )}
      </nav>
      {notice ? <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">{notice}</p> : null}
      {rows.length === 0 ? (
        <section aria-label="Earnings" className="flex flex-col items-center gap-1 rounded-2xl border border-dashed border-white/15 px-4 py-10 text-center">
          <p className="m-0 font-semibold">No reader earnings in {monthName(month)}</p>
          <p className="m-0 text-sm text-muted">They show here once a reader answers a paid question.</p>
        </section>
      ) : (
        <>
          <dl className="m-0 grid grid-cols-3 gap-2 sm:gap-3">
            {([["To pay", total((r) => Math.max(r.toPay, 0))], ["Paid", total((r) => r.payout?.total ?? 0)], ["Refunded", total((r) => -r.reversed)]] as const).map(([label, value]) => (
              <div key={label} className="panel min-w-0 px-3 py-2.5 sm:px-4 sm:py-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="m-0 mt-0.5 text-base font-semibold sm:text-lg">{value}</dd>
              </div>
            ))}
          </dl>
          <section className="panel p-2" aria-label="Earnings">
            <table className="data-table stack">
              <thead><tr><th scope="col">Reader</th><th scope="col">Earned</th><th scope="col">To pay</th><th scope="col"><span className="sr-only">Status</span></th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.readerId}/${r.currency}`}>
                    <td data-label="Reader">
                      {r.name ?? r.email}
                      <span className="block text-xs text-muted">
                        {r.readings === 1 ? "1 reading" : `${r.readings} readings`}
                        {r.reversed ? <span className="text-[#E2B96D]"> · {money(r.currency, -r.reversed)} refunded</span> : null}
                      </span>
                    </td>
                    <td data-label="Earned">{money(r.currency, r.earned)}</td>
                    <td data-label="To pay" className={r.toPay < 0 ? "text-[#E2B96D]" : r.toPay === 0 ? "text-muted" : ""}>
                      {money(r.currency, r.toPay)}
                      {r.toPay < 0 ? <span className="block text-xs text-muted">Carries to next payout</span> : null}
                    </td>
                    <td className="actions text-right">
                      <span className="inline-flex flex-wrap items-center justify-end gap-2">
                        {r.payout ? (
                          <span className="rounded-full bg-[#5DCAA5]/15 px-2.5 py-1 text-xs text-[#7FD9B5]" title={r.payout.note ?? undefined}>
                            Paid {money(r.currency, r.payout.total)} · {formatDate(r.payout.paidAt)}
                          </span>
                        ) : null}
                        {readers.includes(r) && rows.some((x) => x.readerId === r.readerId && x.toPay > 0) ? <button type="button" className="btn" onClick={() => setTarget(r)}>Mark paid</button> : null}
                      </span>
                      {r.payout?.note ? <span className="mt-1 block text-xs text-muted">{r.payout.note}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className="m-0 text-xs text-muted">To pay includes earlier months not yet paid.</p>
        </>
      )}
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
