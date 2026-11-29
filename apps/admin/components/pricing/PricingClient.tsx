"use client";

import { useState } from "react";
import { FormError } from "../FormError";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import { money } from "@/lib/money";

export interface PriceView {
  product: "ai_reading" | "reader_reading";
  spread: "one" | "three";
  currency: "sgd" | "usd";
  mode: Mode;
  amountMinor: number | null;
  pendingMinor: number | null;
  stripePriceId: string | null;
  syncError: string | null;
  updatedAt: string | null;
}

type Mode = "test" | "live";
const SPREAD = { one: "One card", three: "Three pairs" } as const;
const MODE = { test: "Test", live: "Live" } as const;
const CURRENCY = { sgd: "SGD · Singapore", usd: "USD · everywhere else" } as const;
const key = (p: Pick<PriceView, "product" | "spread" | "currency" | "mode">) => `${p.mode}/${p.product}/${p.spread}/${p.currency}`;
/** "4.00" → 400; anything that isn't a plain amount with up to 2 decimals → null. */
const toMinor = (s: string) => (/^\d{1,6}(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s.trim()) * 100) : null);
const toText = (minor: number | null) => (minor === null ? "" : (minor / 100).toFixed(2));
const ERRORS: Record<string, string> = {
  amount_range: "Each price must be between 0.50 and 999,999.99 (Stripe's limits).",
  stripe_not_connected: "That mode's Stripe key isn't set on astro-admin yet (Deployment guide §22).",
  live_prices_missing: "Set all four Live prices and check each says Synced before going live.",
  forbidden: "Only the owner can change prices."
};

export function PricingClient({ prices: initial, onSale: initialOnSale, limit: initialLimit, mode: initialMode, connected }: { prices: PriceView[]; onSale: boolean; limit: number; mode: Mode; connected: Record<Mode, boolean> }) {
  const [prices, setPrices] = useState(initial);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [view, setView] = useState<Mode>(initialMode);
  const ai = prices.filter((p) => p.product === "ai_reading" && p.mode === view);
  const stripeConnected = connected[view];
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(initial.filter((p) => p.product === "ai_reading").map((p) => [key(p), toText(p.pendingMinor ?? p.amountMinor)])));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<"prices" | "selling" | "mode" | null>(null);
  const other: Mode = mode === "test" ? "live" : "test";
  const [onSale, setOnSale] = useState(initialOnSale);
  const [limit, setLimit] = useState(String(initialLimit));
  const [saved, setSaved] = useState({ onSale: initialOnSale, limit: String(initialLimit) });

  const changes = ai.flatMap((p) => {
    const amount = toMinor(draft[key(p)] ?? "");
    const dirty = amount !== null && (amount !== p.amountMinor || p.syncError || !p.stripePriceId);
    return dirty ? [{ product: p.product, spread: p.spread, currency: p.currency, mode: p.mode, amountMinor: amount }] : [];
  });
  const invalid = ai.some((p) => (draft[key(p)] ?? "") !== "" && toMinor(draft[key(p)] ?? "") === null);
  const sellingChanged = onSale !== saved.onSale || limit !== saved.limit;

  async function savePrices(code: string): Promise<string | null> {
    const res = await postJson<{ prices: PriceView[]; saved: number; failed: number }>("/api/pricing", { changes, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setPrices(res.data.prices);
    setError(res.data.failed ? `${res.data.failed} ${res.data.failed === 1 ? "price" : "prices"} couldn't be synced. The old price keeps selling. Try again.` : null);
    setNotice(res.data.saved ? `Saved and synced ${res.data.saved} ${res.data.saved === 1 ? "price" : "prices"}. The owner has been emailed.` : null);
    return null;
  }

  async function switchMode(code: string): Promise<string | null> {
    const res = await postJson("/api/pricing/mode", { mode: other, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setMode(other);
    setView(other);
    setNotice(other === "live" ? "Live: everyone can now buy, and real cards are charged." : "Test mode: customers see AI readings as paused; staff can buy with test cards.");
    return null;
  }

  async function saveSelling(code: string): Promise<string | null> {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 0 || n > 50) return "limit_range";
    const res = await postJson("/api/settings", { values: { ai_reading_on_sale: onSale, ai_per_person_per_day: n }, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setSaved({ onSale, limit: String(n) });
    setNotice("Saved.");
    return null;
  }

  const sellable = prices.filter((p) => p.product === "ai_reading" && p.mode === mode).every((p) => p.stripePriceId);
  return (
    <div className="flex max-w-[960px] flex-col gap-5">
      {notice ? <p role="status" className="m-0 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm">{notice}</p> : null}
      <section className={`panel flex flex-col gap-3 p-5 ${mode === "live" ? "border-[#7CC4A4]/50" : "border-gold/50"}`} aria-labelledby="mode-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="mode-h" className="m-0 flex items-center gap-2.5 text-base font-semibold">
              Stripe mode
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${mode === "live" ? "border-[#7CC4A4]/50 text-[#7CC4A4]" : "border-gold/50 text-gold"}`}>{MODE[mode]}</span>
            </h2>
            <p className="m-0 text-sm text-haze">{mode === "live" ? "Everyone can buy, and real cards are charged." : "Only staff can buy, with Stripe's test cards. Everyone else sees AI readings as paused."}</p>
          </div>
          <button type="button" className="btn" onClick={() => setAsking("mode")}>Switch to {MODE[other]}</button>
        </div>
        <p className="m-0 text-xs text-muted">Readings already paid keep the mode they were paid in, so their refunds still work after a switch. Going live needs all four Live prices synced.</p>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="ai-h">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="ai-h" className="m-0 text-base font-semibold">AI readings</h2>
            <p className="m-0 text-sm text-haze">Test and Live have their own prices in Stripe. Readings already paid keep the price they paid.</p>
          </div>
          <div role="tablist" aria-label="Prices for" className="flex gap-1 rounded-full border border-gold/30 p-1">
            {(["test", "live"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={view === m} onClick={() => setView(m)} className={`min-h-9 rounded-full px-4 text-sm ${view === m ? "bg-gold font-semibold text-night" : "text-haze"}`}>
                {MODE[m]} prices
              </button>
            ))}
          </div>
        </div>
        {!stripeConnected ? <p role="alert" className="m-0 rounded-xl border border-[rgba(226,109,109,.35)] px-4 py-3 text-sm">{`The ${MODE[view]} Stripe key isn't set on astro-admin yet (STRIPE_${view.toUpperCase()}_PRICES_KEY, Deployment guide §22).`}</p> : null}
        <div className="overflow-x-auto">
          <table className="grid min-w-[620px]">
            <thead><tr><th scope="col">Spread</th><th scope="col">Currency</th><th scope="col">Price</th><th scope="col">Stripe</th></tr></thead>
            <tbody>
              {ai.map((p) => (
                <tr key={key(p)}>
                  <td>{SPREAD[p.spread]}</td>
                  <td className="text-haze">{CURRENCY[p.currency]}</td>
                  <td>
                    <label className="sr-only" htmlFor={key(p)}>{`${SPREAD[p.spread]} price in ${p.currency.toUpperCase()}`}</label>
                    <input id={key(p)} inputMode="decimal" className="input max-w-[140px]" placeholder="0.00" value={draft[key(p)] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [key(p)]: e.target.value }))} />
                  </td>
                  <td>
                    {p.syncError ? (
                      <span className="text-[#E26D6D]">Not synced · {p.amountMinor !== null ? `${money(p.currency, p.amountMinor)} still selling` : "not on sale"}</span>
                    ) : p.stripePriceId ? (
                      <span className="text-[#7CC4A4]">Synced</span>
                    ) : (
                      <span className="text-muted">Not set</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <FormError message={invalid ? "Enter amounts like 4.00." : error} />
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-gold" disabled={!stripeConnected || invalid || changes.length === 0} onClick={() => setAsking("prices")}>Save and sync to Stripe</button>
          <span className="text-xs text-muted">Asks for your code. Each price must be 0.50 to 999,999.99 (Stripe's limits).</span>
        </div>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="sell-h">
        <h2 id="sell-h" className="m-0 text-base font-semibold">Selling</h2>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">AI readings on sale{sellable ? "" : ` (set all four ${MODE[mode]} prices first)`}</span>
          <button type="button" role="switch" aria-checked={onSale} aria-label="AI readings on sale" disabled={!sellable && !onSale} onClick={() => setOnSale((v) => !v)} className={`relative h-6 w-11 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${onSale ? "border-gold bg-gold" : "border-gold/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${onSale ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <div className="field max-w-[260px]">
          <label htmlFor="limit">Paid questions per person per day</label>
          <input id="limit" inputMode="numeric" className="input" value={limit} onChange={(e) => setLimit(e.target.value)} />
          <span className="text-xs text-muted">0 to 50. Refunded readings don't count.</span>
        </div>
        <div>
          <button type="button" className="btn btn-gold" disabled={!sellingChanged} onClick={() => setAsking("selling")}>Save</button>
        </div>
      </section>

      <section className="panel flex flex-col gap-2 p-5 opacity-70" aria-labelledby="reader-h">
        <h2 id="reader-h" className="m-0 text-base font-semibold">Readings by a real reader</h2>
        <p className="m-0 text-sm text-haze">Coming in Part 2b. Prices are set here once reader readings open.</p>
      </section>

      <StepUpDialog
        open={asking === "mode"}
        title={`Switch to ${MODE[other]}`}
        description={other === "live" ? <>Go live? Everyone can buy, and real cards are charged. The owner is emailed.</> : <>Switch to Test mode? Customers will see AI readings as paused; only staff can buy, with test cards. The owner is emailed.</>}
        confirmLabel={`Switch to ${MODE[other]}`}
        onConfirm={switchMode}
        onCancel={() => setAsking(null)}
        messages={ERRORS}
      />
      <StepUpDialog
        open={asking === "prices"}
        description={<>Save {changes.length} {MODE[view]} {changes.length === 1 ? "price" : "prices"} and sync to Stripe? The owner is emailed about each change.</>}
        confirmLabel="Save and sync"
        onConfirm={savePrices}
        onCancel={() => setAsking(null)}
        messages={ERRORS}
      />
      <StepUpDialog
        open={asking === "selling"}
        description={<>Save the selling settings? {onSale !== saved.onSale ? (onSale ? "AI readings go on sale now." : "AI readings stop selling now.") : null}</>}
        confirmLabel="Save"
        onConfirm={saveSelling}
        onCancel={() => setAsking(null)}
        messages={{ ...ERRORS, limit_range: "Paid questions per day must be a whole number from 0 to 50." }}
      />
    </div>
  );
}
