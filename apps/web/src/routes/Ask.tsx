import type { AskOptions } from "@astro/app-core/paid/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { postJson } from "@/lib/client";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";

const DRAFT = "astro.ask.draft";
type Refused = "support" | "paused" | "limit" | "verify" | "failed" | null;

const readDraft = (): { question: string; spread: "one" | "three" } => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null") as { question?: unknown; spread?: unknown } | null;
    return { question: typeof d?.question === "string" ? d.question.slice(0, 280) : "", spread: d?.spread === "one" ? "one" : "three" };
  } catch {
    return { question: "", spread: "three" };
  }
};
const saveDraft = (d: { question: string; spread: string }) => {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(d));
  } catch {
    /* private mode: the draft just isn't kept */
  }
};

/** Only Stripe's own checkout (or the local stand-in in development) may take the person away to pay. */
function checkoutUrl(url: unknown): string | null {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" || u.hostname === "127.0.0.1" || u.hostname === "localhost" ? u.href : null;
  } catch {
    return null;
  }
}

/** Ask: one paid question (mockups P1, P2, D1). Guests see the sign-up prompt. */
export default function AskPage() {
  const { t, user } = useSession();
  useTitle(t("app.ask.meta"));
  if (!user) return <AskGuest />;
  return <AskForm />;
}

function AskGuest() {
  const { t } = useSession();
  const option = (title: string, text: string) => (
    <div className="panel flex flex-col gap-2 p-5">
      <h2 className="m-0 font-display text-2xl font-medium">{title}</h2>
      <p className="m-0 text-sm leading-relaxed text-haze">{text}</p>
    </div>
  );
  return (
    <div data-page className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 rounded-3xl border border-gold bg-[radial-gradient(90%_140%_at_100%_0%,#3A2F6B_0%,#1C1838_45%,#14142A_100%)] p-6 lg:p-8">
        <span className="eyebrow">{t("app.ask.eyebrow")}</span>
        <h1 className="m-0 font-display text-4xl font-medium leading-tight lg:text-5xl">{t("app.ask.title")}</h1>
        <p className="m-0 leading-relaxed text-haze">{t("app.ask.lede")}</p>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        {option(t("app.ask.ai_title"), t("app.ask.ai_text"))}
        {option(t("app.ask.reader_title"), t("app.ask.reader_text"))}
      </div>
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-haze">{t("app.ask.guest_note")}</p>
        <div className="actions">
          <a href="/sign-up" className="btn-gold">
            {t("app.ask.guest_cta")}
          </a>
        </div>
      </div>
    </div>
  );
}

function AskForm() {
  const { t, user } = useSession();
  const [sp] = useSearchParams();
  const cancelled = sp.get("cancelled") === "1";
  const { data, error } = useData<AskOptions>("/api/ask/options");
  const [draft, setDraft] = useState(readDraft);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused>(null);
  useEffect(() => saveDraft(draft), [draft]);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;

  // Paused, limit and support replace the pay button; a failed attempt shows a message above it, so it can be retried.
  const state: Refused = refused === "verify" || refused === "failed" ? null : (refused ?? (data.state === "open" ? null : data.state));
  const price = data.prices[draft.spread];
  const priceText = price === null ? "" : formatMoney(price, data.currency);
  const question = draft.question.trim();
  const canPay = !busy && !state && question.length > 0 && price !== null;

  async function pay() {
    if (!canPay) return;
    if (!user?.emailVerified) return setRefused("verify");
    setBusy(true);
    const res = await postJson<{ url: string }>("/api/ask", { question, spread: draft.spread });
    const url = res.ok ? checkoutUrl(res.data.url) : null;
    if (url) return window.location.assign(url);
    setBusy(false);
    const code = (res.data as { error?: string }).error;
    setRefused(code === "support" || code === "paused" || code === "limit" ? code : code === "email_not_verified" ? "verify" : "failed");
  }

  const spreadButton = (s: "one" | "three") => {
    const on = draft.spread === s;
    const p = data.prices[s];
    return (
      <button
        key={s}
        type="button"
        role="radio"
        aria-checked={on}
        onClick={() => setDraft((d) => ({ ...d, spread: s }))}
        className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-sm ${on ? "bg-gold font-semibold text-night" : "text-haze"}`}
      >
        <span>{t(s === "one" ? "app.ask.spread_one" : "app.ask.spread_three")}</span>
        {p !== null ? <span className={`text-xs ${on ? "font-medium" : "text-muted"}`}>{formatMoney(p, data.currency)}</span> : null}
      </button>
    );
  };

  const blocked = state === "support" || state === "paused" || state === "limit" ? <AskState state={state} limit={data.limit} resetsAt={data.resetsAt} onEdit={() => setRefused(null)} /> : null;
  const payArea = blocked ?? (
    <div className="flex flex-col gap-3">
      {data.mode === "test" ? (
        <p role="note" className="m-0 rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-sm leading-relaxed">
          {t("app.ask.test_mode")}
        </p>
      ) : null}
      {refused === "verify" || refused === "failed" ? (
        <p role="alert" className="m-0 text-sm text-error">
          {refused === "verify" ? t("app.ask.verify_email") : t("app.common.went_wrong")}
        </p>
      ) : null}
      <button type="button" className="btn-gold" disabled={!canPay} onClick={() => void pay()} aria-busy={busy || undefined}>
        {busy ? t("app.ask.paying") : t("app.ask.pay", { price: priceText })}
      </button>
      <p className="m-0 text-center text-xs leading-relaxed text-muted lg:text-left">{t("app.ask.pay_note")}</p>
    </div>
  );

  return (
    <div data-page className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="eyebrow">{t("app.ask.eyebrow")}</span>
        <h1 className="m-0 font-display text-4xl font-medium leading-tight lg:text-5xl">{t("app.ask.form_title")}</h1>
      </div>
      {cancelled && !refused ? (
        <p role="status" className="m-0 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm leading-relaxed">
          {t("app.ask.cancelled")}
        </p>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label={t("app.ask.form_title")} className="panel flex flex-col gap-5 p-5 lg:p-6">
          <div className="flex flex-col gap-2">
            <label htmlFor="ask-q" className="text-sm font-medium text-haze">
              {t("app.ask.question_label")}
            </label>
            <textarea
              id="ask-q"
              className="input min-h-24 resize-none"
              rows={3}
              maxLength={280}
              value={draft.question}
              onChange={(e) => {
                setDraft((d) => ({ ...d, question: e.target.value }));
                if (refused === "support" || refused === "failed") setRefused(null);
              }}
            />
            <span className="flex justify-between gap-3 text-xs text-muted">
              <span>{t("app.ask.question_hint")}</span>
              <span>{t("app.ask.count", { n: String(draft.question.length) })}</span>
            </span>
          </div>
          <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
            <legend className="mb-2.5 p-0 text-sm font-medium text-haze">{t("app.ask.who_label")}</legend>
            <div className="flex flex-col gap-2 rounded-2xl border border-gold p-4 shadow-[inset_0_0_0_1px_#D8B46A]">
              <span className="font-display text-2xl">{t("app.ask.ai_title")}</span>
              <span className="text-sm leading-relaxed text-haze">{t("app.ask.ai_text")}</span>
              <span className="flex flex-wrap gap-1.5">
                {(["app.ask.ai_chip_pick", "app.ask.ai_chip_checked", "app.ask.ai_chip_time"] as const).map((k) => (
                  <span key={k} className="rounded-full border border-gold/20 px-2.5 py-0.5 text-xs text-haze">
                    {t(k)}
                  </span>
                ))}
              </span>
            </div>
            <div className="flex flex-col gap-2 rounded-2xl border border-gold/25 p-4 opacity-55" aria-disabled="true">
              <span className="flex items-center justify-between gap-3">
                <span className="font-display text-2xl">{t("app.ask.reader_title")}</span>
                <span className="rounded-full border border-gold/20 px-2.5 py-0.5 text-xs text-haze">{t("app.ask.soon")}</span>
              </span>
              <span className="text-sm leading-relaxed text-haze">{t("app.ask.reader_text")}</span>
            </div>
          </fieldset>
          <div className="flex flex-col gap-2">
            <span id="ask-spread" className="text-sm font-medium text-haze">
              {t("app.ask.spread_label")}
            </span>
            <div role="radiogroup" aria-labelledby="ask-spread" className="flex gap-1 rounded-[18px] border border-gold/20 bg-night p-1">
              {spreadButton("one")}
              {spreadButton("three")}
            </div>
            <span className="text-xs text-muted">{t("app.ask.currency_note")}</span>
          </div>
          <div className="lg:hidden">{payArea}</div>
        </section>
        <aside aria-labelledby="ask-sum" className="panel flex flex-col gap-4 border-gold/40 bg-[linear-gradient(160deg,#241F46,#14142A)] p-5 lg:p-6">
          <h2 id="ask-sum" className="m-0 hidden font-display text-[28px] font-medium lg:block">
            {t("app.ask.summary_title")}
          </h2>
          <dl className="m-0 hidden lg:block">
            {[
              [t("app.ask.summary_by"), t("app.ask.summary_by_ai")],
              [t("app.ask.summary_spread"), t(draft.spread === "one" ? "app.ask.summary_cards_one" : "app.ask.summary_cards_three")],
              [t("app.ask.summary_time"), t("app.ask.summary_time_value")],
              [t("app.ask.summary_price"), priceText]
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-gold/10 py-2.5 text-sm last:border-0">
                <dt className="text-muted">{k}</dt>
                <dd className="m-0 text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="hidden lg:block">{payArea}</div>
          <p className="m-0 text-xs leading-relaxed text-haze">{t("app.ask.safety")}</p>
          <p className="m-0 text-xs leading-relaxed text-muted">{t("app.ask.privacy")}</p>
        </aside>
      </div>
    </div>
  );
}

/** What replaces the pay button when the person can't pay (mockup P2). */
function AskState({ state, limit, resetsAt, onEdit }: { state: "support" | "paused" | "limit"; limit: number; resetsAt: string; onEdit: () => void }) {
  const { t, user } = useSession();
  const zone = user?.timeZone ?? "UTC";
  if (state === "support")
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-gold/20 bg-ink p-4">
        <h2 className="m-0 font-display text-2xl font-medium">{t("app.ask.support_title")}</h2>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ask.support_text")}</p>
        <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
          <li className="flex justify-between gap-3 rounded-xl bg-night px-3 py-2.5">
            <span>{t("app.ask.support_sg")}</span>
            <a href="tel:1767">{t("app.ask.support_sg_number")}</a>
          </li>
          <li className="flex justify-between gap-3 rounded-xl bg-night px-3 py-2.5">
            <span>{t("app.ask.support_other")}</span>
            <a href="https://findahelpline.com" target="_blank" rel="noopener noreferrer">
              {t("app.ask.support_other_link")}
            </a>
          </li>
        </ul>
        <button type="button" className="btn-ghost" onClick={onEdit}>
          {t("app.ask.support_edit")}
        </button>
      </div>
    );
  if (state === "limit") {
    const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(resetsAt));
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-gold/20 bg-ink p-4">
        <h2 className="m-0 font-display text-2xl font-medium">{t("app.ask.limit_title", { n: String(limit) })}</h2>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ask.limit_text", { time: `${time} on ${new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: zone }).format(new Date(resetsAt))}` })}</p>
        <a className="btn-ghost" href="/journal">
          {t("app.ask.limit_button")}
        </a>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gold/20 bg-ink p-4">
      <h2 className="m-0 font-display text-2xl font-medium">{t("app.ask.paused_title")}</h2>
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ask.paused_text")}</p>
    </div>
  );
}
