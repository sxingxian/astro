"use client";

import { useState } from "react";
import { FormError } from "../FormError";
import { StepUpDialog } from "../StepUpDialog";
import { postJson } from "@/lib/client";
import { money } from "@/lib/money";

export interface PriceView {
  product: "ai_reading" | "reader_reading" | "challenge" | "daily_pass" | "ziwei_ai" | "ziwei_reader";
  spread: "one" | "three" | "d14" | "d30" | "decade" | "year" | "question" | "chart" | "pair" | "celtic";
  currency: "sgd" | "usd";
  mode: Mode;
  amountMinor: number | null;
  pendingMinor: number | null;
  stripePriceId: string | null;
  syncError: string | null;
  updatedAt: string | null;
}

type Mode = "test" | "live";
const SPREAD = { one: "One card", three: "Three pairs", d14: "14 days", d30: "30 days", decade: "Decade", year: "This year", question: "A question", chart: "Whole chart", pair: "Together (two charts)", celtic: "Celtic Cross (AI only)" } as const;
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

/** Real readers: selling, timing and the reader's share. All owner-only, saved with a code. */
export interface ReaderSettings {
  reader_reading_on_sale: boolean;
  reader_per_person_per_day: number;
  reader_accept_hours: number;
  reader_hold_hours: number;
  reader_deadline_hours: number;
  follow_up_days: number;
  reader_share_percent: number;
}
const READER_FIELDS: { key: Exclude<keyof ReaderSettings, "reader_reading_on_sale">; label: string; hint: string; min: number; max: number }[] = [
  { key: "reader_per_person_per_day", label: "Reader readings per person per day", hint: "0 to 50. Refunded readings don't count.", min: 0, max: 50 },
  { key: "reader_accept_hours", label: "Hours a chosen reader has to accept", hint: "1 to 72. Then it goes to the open queue.", min: 1, max: 72 },
  { key: "reader_hold_hours", label: "Hours a reader may hold a request", hint: "1 to 72, never past the deadline.", min: 1, max: 72 },
  { key: "reader_deadline_hours", label: "Hours until a reading is due", hint: "12 to 168. Not delivered by then: refunded in full.", min: 12, max: 168 },
  { key: "follow_up_days", label: "Days to ask the one follow-up", hint: "1 to 30, from delivery.", min: 1, max: 30 },
  { key: "reader_share_percent", label: "Reader's share (%)", hint: "0 to 100. Applies to readings delivered after a change.", min: 0, max: 100 }
];

type ChallengeMode = "off" | "free" | "paid";
const CHALLENGE_MODES: { value: ChallengeMode; label: string; hint: string }[] = [
  { value: "off", label: "Off", hint: "Not offered." },
  { value: "free", label: "Free", hint: "Once per AI reading, at no charge." },
  { value: "paid", label: "Paid", hint: "Once per AI reading, for the price below." }
];

export function PricingClient({ prices: initial, onSale: initialOnSale, limit: initialLimit, ownLimit: initialOwnLimit, mode: initialMode, connected, readerSettings, challengeMode: initialChallenge, ziweiOnSale: initialZiweiOnSale, ziweiReader: initialZiweiReader }: { prices: PriceView[]; onSale: boolean; limit: number; ownLimit: number; mode: Mode; connected: Record<Mode, boolean>; readerSettings: ReaderSettings; challengeMode: ChallengeMode; ziweiOnSale: boolean; ziweiReader: { onSale: boolean; deadlineHours: number } }) {
  const [prices, setPrices] = useState(initial);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [view, setView] = useState<Mode>(initialMode);
  const ai = prices.filter((p) => p.product === "ai_reading" && p.mode === view);
  const reader = prices.filter((p) => p.product === "reader_reading" && p.mode === view);
  const challengeRows = prices.filter((p) => p.product === "challenge" && p.mode === view);
  const passRows = prices.filter((p) => p.product === "daily_pass" && p.mode === view);
  const ziweiRows = prices.filter((p) => p.product === "ziwei_ai" && p.mode === view);
  const [ziweiOnSale, setZiweiOnSale] = useState(initialZiweiOnSale);
  const [ziweiSaved, setZiweiSaved] = useState(initialZiweiOnSale);
  const ziweiSellable = prices.filter((p) => p.product === "ziwei_ai" && p.mode === mode).some((p) => p.stripePriceId);
  const zwReaderRows = prices.filter((p) => p.product === "ziwei_reader" && p.mode === view);
  const zwReaderSellable = prices.filter((p) => p.product === "ziwei_reader" && p.mode === mode).some((p) => p.stripePriceId);
  const [zwReader, setZwReader] = useState({ onSale: initialZiweiReader.onSale, hours: String(initialZiweiReader.deadlineHours) });
  const [zwReaderSaved, setZwReaderSaved] = useState(zwReader);
  const [challenge, setChallenge] = useState<ChallengeMode>(initialChallenge);
  const [savedChallenge, setSavedChallenge] = useState<ChallengeMode>(initialChallenge);
  const stripeConnected = connected[view];
  const [draft, setDraft] = useState<Record<string, string>>(() => Object.fromEntries(initial.map((p) => [key(p), toText(p.pendingMinor ?? p.amountMinor)])));
  const [rs, setRs] = useState(() => Object.fromEntries(READER_FIELDS.map((f) => [f.key, String(readerSettings[f.key])])) as Record<string, string>);
  const [readerOnSale, setReaderOnSale] = useState(readerSettings.reader_reading_on_sale);
  const [readerSaved, setReaderSaved] = useState({ onSale: readerSettings.reader_reading_on_sale, rs });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState<"prices" | "selling" | "mode" | "reader" | "challenge" | "ziwei" | "ziwei_reader" | null>(null);
  const other: Mode = mode === "test" ? "live" : "test";
  const [onSale, setOnSale] = useState(initialOnSale);
  const [limit, setLimit] = useState(String(initialLimit));
  const [ownLimit, setOwnLimit] = useState(String(initialOwnLimit));
  const [saved, setSaved] = useState({ onSale: initialOnSale, limit: String(initialLimit), ownLimit: String(initialOwnLimit) });

  const changesFor = (rows: PriceView[]) => rows.flatMap((p) => {
    const amount = toMinor(draft[key(p)] ?? "");
    const dirty = amount !== null && (amount !== p.amountMinor || p.syncError || !p.stripePriceId);
    return dirty ? [{ product: p.product, spread: p.spread, currency: p.currency, mode: p.mode, amountMinor: amount }] : [];
  });
  const [priceTab, setPriceTab] = useState<PriceView["product"]>("ai_reading");
  const changes = changesFor({ ai_reading: ai, challenge: challengeRows, reader_reading: reader, daily_pass: passRows, ziwei_ai: ziweiRows, ziwei_reader: zwReaderRows }[priceTab]);
  const invalidIn = (rows: PriceView[]) => rows.some((p) => (draft[key(p)] ?? "") !== "" && toMinor(draft[key(p)] ?? "") === null);
  const sellingChanged = onSale !== saved.onSale || limit !== saved.limit || ownLimit !== saved.ownLimit;

  async function savePrices(code: string): Promise<string | null> {
    const res = await postJson<{ prices: PriceView[]; saved: number; failed: number }>("/api/pricing", { changes, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setPrices(res.data.prices);
    setError(res.data.failed ? `${res.data.failed} ${res.data.failed === 1 ? "price" : "prices"} couldn't be synced. The old price keeps selling. Try again.` : null);
    setNotice(res.data.saved ? `Saved and synced ${res.data.saved} ${res.data.saved === 1 ? "price" : "prices"}. The owner has been emailed.` : null);
    return null;
  }

  async function saveChallenge(code: string): Promise<string | null> {
    const res = await postJson("/api/settings", { values: { challenge_mode: challenge }, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setSavedChallenge(challenge);
    setNotice("Saved. Readings that already have a challenge keep it.");
    return null;
  }

  async function saveZiwei(code: string): Promise<string | null> {
    const res = await postJson("/api/settings", { values: { ziwei_ai_on_sale: ziweiOnSale }, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setZiweiSaved(ziweiOnSale);
    setNotice(ziweiOnSale ? "Saved. Zi Wei readings are on sale." : "Saved. Zi Wei readings stopped selling; readings already paid are still written.");
    return null;
  }

  async function saveZiweiReader(code: string): Promise<string | null> {
    const hours = Number(zwReader.hours);
    if (!Number.isInteger(hours) || hours < 24 || hours > 168) return "range_zw_hours";
    const res = await postJson("/api/settings", { values: { ziwei_reader_on_sale: zwReader.onSale, ziwei_reader_deadline_hours: hours }, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setZwReaderSaved(zwReader);
    setNotice(zwReader.onSale ? "Saved. Zi Wei readings by real readers are on sale." : "Saved. Zi Wei readings by real readers aren't on sale; requests already paid are still read.");
    return null;
  }

  async function saveReader(code: string): Promise<string | null> {
    const values: Record<string, unknown> = { reader_reading_on_sale: readerOnSale };
    for (const f of READER_FIELDS) {
      const n = Number(rs[f.key]);
      if (!Number.isInteger(n) || n < f.min || n > f.max) return `range_${f.key}`;
      values[f.key] = n;
    }
    const res = await postJson("/api/settings", { values, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setReaderSaved({ onSale: readerOnSale, rs });
    setNotice("Saved.");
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
    const own = Number(ownLimit);
    if (![n, own].every((x) => Number.isInteger(x) && x >= 0 && x <= 50)) return "limit_range";
    const res = await postJson("/api/settings", { values: { ai_reading_on_sale: onSale, ai_per_person_per_day: n, own_ai_per_person_per_day: own }, code });
    if (!res.ok) return res.data.error ?? "server_error";
    setAsking(null);
    setSaved({ onSale, limit: String(n), ownLimit: String(own) });
    setNotice("Saved.");
    return null;
  }

  const sellable = prices.filter((p) => p.product === "ai_reading" && p.mode === mode).every((p) => p.stripePriceId);
  const readerSellable = prices.filter((p) => p.product === "reader_reading" && p.mode === mode).every((p) => p.stripePriceId);
  const readerChanged = readerOnSale !== readerSaved.onSale || READER_FIELDS.some((f) => rs[f.key] !== readerSaved.rs[f.key]);
  const priceTable = (rows: PriceView[], product: PriceView["product"]) => (
    <>
      <div className="overflow-x-auto">
        <table className="data-table stack sm:min-w-[620px]">
          <thead><tr><th scope="col">{product === "daily_pass" ? "Length" : product === "ziwei_ai" || product === "ziwei_reader" ? "Reading" : "Spread"}</th><th scope="col">Currency</th><th scope="col">Price</th><th scope="col">Stripe</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={key(p)}>
                <td data-label={product === "daily_pass" ? "Length" : product === "ziwei_ai" || product === "ziwei_reader" ? "Reading" : "Spread"}>{SPREAD[p.spread]}</td>
                <td data-label="Currency" className="text-haze">{CURRENCY[p.currency]}</td>
                <td data-label="Price">
                  <label className="sr-only" htmlFor={key(p)}>{`${SPREAD[p.spread]} price in ${p.currency.toUpperCase()}`}</label>
                  <input id={key(p)} inputMode="decimal" className="input max-w-[140px]" placeholder="0.00" value={draft[key(p)] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [key(p)]: e.target.value }))} />
                </td>
                <td data-label="Stripe">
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
      <FormError message={invalidIn(rows) ? "Enter amounts like 4.00." : error} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-primary" disabled={!stripeConnected || invalidIn(rows) || changesFor(rows).length === 0} onClick={() => (setPriceTab(product), setAsking("prices"))}>Save and sync to Stripe</button>
        <span className="text-xs text-muted">Asks for your code. Each price must be 0.50 to 999,999.99 (Stripe's limits).</span>
      </div>
    </>
  );
  return (
    <div className="flex max-w-[960px] flex-col gap-5">
      {notice ? <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm">{notice}</p> : null}
      <section className={`panel flex flex-col gap-3 p-5 ${mode === "live" ? "border-[#7CC4A4]/50" : "border-accent/50"}`} aria-labelledby="mode-h">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="mode-h" className="m-0 flex items-center gap-2.5 text-base font-semibold">
              Stripe mode
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${mode === "live" ? "border-[#7CC4A4]/50 text-[#7CC4A4]" : "border-accent/50 text-accent"}`}>{MODE[mode]}</span>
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
          <div role="tablist" aria-label="Prices for" className="flex gap-1 rounded-full border border-accent/30 p-1">
            {(["test", "live"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={view === m} onClick={() => setView(m)} className={`min-h-9 rounded-full px-4 text-sm ${view === m ? "bg-accent font-semibold text-night" : "text-haze"}`}>
                {MODE[m]} prices
              </button>
            ))}
          </div>
        </div>
        {!stripeConnected ? <p role="alert" className="m-0 rounded-xl border border-[rgba(226,109,109,.35)] px-4 py-3 text-sm">{`The ${MODE[view]} Stripe key isn't set on astro-admin yet (STRIPE_${view.toUpperCase()}_PRICES_KEY, Deployment guide §22).`}</p> : null}
        {priceTable(ai, "ai_reading")}
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="challenge-h">
        <div className="flex flex-col gap-1">
          <h2 id="challenge-h" className="m-0 text-base font-semibold">Challenge this reading · {MODE[view]} prices</h2>
          <p className="m-0 text-sm text-haze">Under a ready AI reading: the strongest other way to read the same cards, written and checked like the reading. Never on real readers&apos; readings.</p>
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="sr-only">Challenge this reading</legend>
          <div className="flex flex-wrap gap-2">
            {CHALLENGE_MODES.map((m) => (
              <label key={m.value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 text-sm ${challenge === m.value ? "border-accent bg-accent/10" : "border-accent/25"}`}>
                <input type="radio" name="challenge-mode" value={m.value} checked={challenge === m.value} onChange={() => setChallenge(m.value)} className="accent-[#8CB2FF]" />
                {m.label}
              </label>
            ))}
          </div>
          <span className="text-xs text-muted">{CHALLENGE_MODES.find((m) => m.value === challenge)?.hint} A challenge already asked for finishes whatever you choose.</span>
        </fieldset>
        <div>
          <button type="button" className="btn btn-primary" disabled={challenge === savedChallenge} onClick={() => setAsking("challenge")}>Save</button>
        </div>
        {challenge === "paid" || savedChallenge === "paid" ? (
          <>
            <p className="m-0 rounded-xl border border-accent/25 px-4 py-3 text-sm text-haze">Stripe keeps about S$0.50 plus 3.4% of each payment, so fees under S$2 lose much of their value. Failed paid challenges are refunded automatically.</p>
            {priceTable(challengeRows, "challenge")}
          </>
        ) : (
          <p className="m-0 text-xs text-muted">Stripe keeps about S$0.50 plus 3.4% of each payment, so fees under S$2 lose much of their value. Prices appear here when you choose Paid.</p>
        )}
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="sell-h">
        <h2 id="sell-h" className="m-0 text-base font-semibold">AI readings: selling</h2>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">AI readings on sale{sellable ? "" : ` (set all four ${MODE[mode]} prices first)`}</span>
          <button type="button" role="switch" aria-checked={onSale} aria-label="AI readings on sale" disabled={!sellable && !onSale} onClick={() => setOnSale((v) => !v)} className={`relative h-6 w-11 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${onSale ? "border-accent bg-accent" : "border-accent/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${onSale ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <div className="field max-w-[260px]">
          <label htmlFor="limit">Paid questions per person per day</label>
          <input id="limit" inputMode="numeric" className="input" value={limit} onChange={(e) => setLimit(e.target.value)} />
          <span className="text-xs text-muted">0 to 50. Refunded readings don't count.</span>
        </div>
        <div className="field max-w-[260px]">
          <label htmlFor="own-limit">Own-deck AI readings per person per day</label>
          <input id="own-limit" inputMode="numeric" className="input" value={ownLimit} onChange={(e) => setOwnLimit(e.target.value)} />
          <span className="text-xs text-muted">0 to 50. AI readings of draws people log from their own deck; counted apart from the paid questions above.</span>
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={!sellingChanged} onClick={() => setAsking("selling")}>Save</button>
        </div>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="reader-h">
        <div className="flex flex-col gap-1">
          <h2 id="reader-h" className="m-0 text-base font-semibold">Readings by a real reader · {MODE[view]} prices</h2>
          <p className="m-0 text-sm text-haze">Same price whichever reader the person chooses. Switch Test and Live with the tabs above.</p>
        </div>
        {priceTable(reader, "reader_reading")}
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="reader-sell-h">
        <h2 id="reader-sell-h" className="m-0 text-base font-semibold">Real readers: selling, timing and share</h2>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">Reader readings on sale{readerSellable ? "" : ` (set all four ${MODE[mode]} reader prices first)`}</span>
          <button type="button" role="switch" aria-checked={readerOnSale} aria-label="Reader readings on sale" disabled={!readerSellable && !readerOnSale} onClick={() => setReaderOnSale((v) => !v)} className={`relative h-6 w-11 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${readerOnSale ? "border-accent bg-accent" : "border-accent/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${readerOnSale ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <p className="m-0 text-xs text-muted">Readers who are approved and taking requests are listed on Ask. With none, reader readings show as paused.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {READER_FIELDS.map((f) => (
            <div key={f.key} className="field">
              <label htmlFor={f.key}>{f.label}</label>
              <input id={f.key} inputMode="numeric" className="input" value={rs[f.key] ?? ""} onChange={(e) => setRs((v) => ({ ...v, [f.key]: e.target.value }))} />
              <span className="text-xs text-muted">{f.hint}</span>
            </div>
          ))}
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={!readerChanged} onClick={() => setAsking("reader")}>Save</button>
        </div>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="pass-h">
        <div className="flex flex-col gap-1">
          <h2 id="pass-h" className="m-0 text-base font-semibold">Daily pass · {MODE[view]} prices</h2>
          <p className="m-0 text-sm text-haze">One payment, no renewal. Opens Numbers (and the Zi Wei daily insight once that's built). On sale while Numbers is on in Site settings. To refund one, refund the payment in Stripe: the pass ends when Stripe confirms.</p>
        </div>
        {priceTable(passRows, "daily_pass")}
      </section>
      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="ziwei-h">
        <div className="flex flex-col gap-1">
          <h2 id="ziwei-h" className="m-0 text-base font-semibold">Zi Wei AI readings · {MODE[view]} prices</h2>
          <p className="m-0 text-sm text-haze">The whole chart, the current decade, this year, or a question, read from the person&apos;s saved chart, written and checked like tarot AI readings (card held, charged on delivery). They count toward the same daily limit. Needs Zi Wei switched on in Site settings.</p>
        </div>
        {priceTable(ziweiRows, "ziwei_ai")}
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">Zi Wei readings on sale{ziweiSellable ? "" : ` (set the ${MODE[mode]} Zi Wei prices first)`}</span>
          <button type="button" role="switch" aria-checked={ziweiOnSale} aria-label="Zi Wei readings on sale" disabled={!ziweiOnSale && !ziweiSellable} onClick={() => setZiweiOnSale((v) => !v)} className={`relative h-6 w-11 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${ziweiOnSale ? "border-accent bg-accent" : "border-accent/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${ziweiOnSale ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={ziweiOnSale === ziweiSaved} onClick={() => setAsking("ziwei")}>Save</button>
        </div>
      </section>
      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="zw-reader-h">
        <div className="flex flex-col gap-1">
          <h2 id="zw-reader-h" className="m-0 text-base font-semibold">Zi Wei by a real reader · {MODE[view]} prices</h2>
          <p className="m-0 text-sm text-haze">The same three readings, by a reader you or an admin approved for Zi Wei (Readers page). Same price whichever reader. They count toward the reader readings per person per day; the hold, accept time, follow-up and share above apply too.</p>
        </div>
        {priceTable(zwReaderRows, "ziwei_reader")}
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="text-sm">Zi Wei reader readings on sale{zwReaderSellable ? "" : ` (set the ${MODE[mode]} prices first)`}</span>
          <button type="button" role="switch" aria-checked={zwReader.onSale} aria-label="Zi Wei reader readings on sale" disabled={!zwReader.onSale && !zwReaderSellable} onClick={() => setZwReader((v) => ({ ...v, onSale: !v.onSale }))} className={`relative h-6 w-11 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${zwReader.onSale ? "border-accent bg-accent" : "border-accent/40 bg-transparent"}`}>
            <span className={`absolute left-0.5 top-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${zwReader.onSale ? "translate-x-5 bg-night" : "bg-moon"}`} />
          </button>
        </div>
        <p className="m-0 text-xs text-muted">With no approved Zi Wei reader taking requests, these show as paused.</p>
        <div className="field max-w-[300px]">
          <label htmlFor="zw-hours">Hours until a Zi Wei reading is due</label>
          <input id="zw-hours" inputMode="numeric" className="input" value={zwReader.hours} onChange={(e) => setZwReader((v) => ({ ...v, hours: e.target.value }))} />
          <span className="text-xs text-muted">24 to 168. Also the time to answer its follow-up. Not delivered by then: refunded in full.</span>
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={zwReader.onSale === zwReaderSaved.onSale && zwReader.hours === zwReaderSaved.hours} onClick={() => setAsking("ziwei_reader")}>Save</button>
        </div>
      </section>
      <StepUpDialog
        open={asking === "ziwei_reader"}
        description={<>Save the Zi Wei reader settings? {zwReader.onSale !== zwReaderSaved.onSale ? (zwReader.onSale ? "They go on sale now." : "They stop selling now.") : null}</>}
        confirmLabel="Save"
        onConfirm={saveZiweiReader}
        onCancel={() => setAsking(null)}
        messages={{ ...ERRORS, range_zw_hours: "Hours until a Zi Wei reading is due: a whole number from 24 to 168." }}
      />
      <StepUpDialog
        open={asking === "ziwei"}
        description={<>{ziweiOnSale ? "Put Zi Wei AI readings on sale now?" : "Stop selling Zi Wei AI readings? Readings already paid are still written."}</>}
        confirmLabel="Save"
        onConfirm={saveZiwei}
        onCancel={() => setAsking(null)}
        messages={ERRORS}
      />
      <StepUpDialog
        open={asking === "challenge"}
        description={<>Set Challenge this reading to {CHALLENGE_MODES.find((m) => m.value === challenge)?.label}? It applies to readings without a challenge yet.</>}
        confirmLabel="Save"
        onConfirm={saveChallenge}
        onCancel={() => setAsking(null)}
        messages={ERRORS}
      />
      <StepUpDialog
        open={asking === "reader"}
        description={<>Save the real reader settings? {readerOnSale !== readerSaved.onSale ? (readerOnSale ? "Reader readings go on sale now." : "Reader readings stop selling now.") : null}</>}
        confirmLabel="Save"
        onConfirm={saveReader}
        onCancel={() => setAsking(null)}
        messages={{ ...ERRORS, ...Object.fromEntries(READER_FIELDS.map((f) => [`range_${f.key}`, `${f.label}: a whole number from ${f.min} to ${f.max}.`])) }}
      />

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
        description={<>Save {changes.length} {MODE[view]} {{ ai_reading: "", reader_reading: "reader ", challenge: "challenge ", daily_pass: "Daily pass ", ziwei_ai: "Zi Wei ", ziwei_reader: "Zi Wei reader " }[priceTab]}{changes.length === 1 ? "price" : "prices"} and sync to Stripe? The owner is emailed about each change.</>}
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
        messages={{ ...ERRORS, limit_range: "Each daily limit must be a whole number from 0 to 50." }}
      />
    </div>
  );
}
