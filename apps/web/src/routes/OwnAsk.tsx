import { CardFace } from "@astro/ui";
import { deckFace } from "@/lib/deck";
import { formatMoney } from "@astro/app-core/paid/money";
import { useState } from "react";
import { useLocation, useParams, useSearchParams } from "react-router";
import { kindOf, seasonName } from "@/lib/season";
import { postJson } from "@/lib/client";
import { Failed, Loading, useData } from "../data";
import { useMarseilleArt } from "../marseille";
import { useSession, useTitle } from "../session";
import { AskState, checkoutUrl } from "./Ask";
import type { OwnDrawData } from "./OwnDraw";

type Refused = "support" | "paused" | "limit" | "verify" | "failed" | null;

/**
 * U3: pay for an AI reading of a logged own-deck draw (mockup "P5 · Ask AI to read your own-deck draw"), or of a
 * seasonal spread (Plan 5 Part 4b), at /season/{id}/ask: the same form, at the Three pairs price.
 */
export default function OwnAskPage() {
  const { id = "" } = useParams();
  const base = useLocation().pathname.startsWith("/season/") ? "season" : "own";
  const { data, error } = useData<OwnDrawData>(`/api/${base}/${encodeURIComponent(id)}`);
  // An Astro Marseille spread's cards are drawn in its line art (its own file), loaded before the page shows.
  const art = useMarseilleArt(data?.reading.deck === "astro_marseille");
  if (error) return <Failed error={error} />;
  if (!data || (data.reading.deck === "astro_marseille" && !art)) return <Loading />;
  return <OwnAskForm id={id} data={data} base={base} />;
}

function OwnAskForm({ id, data, base }: { id: string; data: OwnDrawData; base: "own" | "season" }) {
  const { t, user } = useSession();
  useTitle(t("app.own.ask_heading"));
  const [question, setQuestion] = useState(data.question ?? "");
  const [busy, setBusy] = useState(false);
  // Arriving from the Log a draw form after its checkout was refused (?why=…): show why, with the draw already saved.
  const why = useSearchParams()[0].get("why");
  const [refused, setRefused] = useState<Refused>(why === "support" || why === "paused" || why === "limit" || why === "verify" || why === "failed" ? why : null);
  const { reading, options } = data;
  const art = useMarseilleArt(reading.deck === "astro_marseille") ?? undefined; // already loaded by the page
  // An own oracle deck's log (spec 2026-12-20 §8) costs as one card (1 card) or three (2–3); a seasonal spread as Three pairs.
  const typed = reading.spread === "oracle_own" ? (data.oracleCards ?? []) : null;
  const price = options.prices[typed ? (typed.length > 1 ? "three" : "one") : reading.spread === "one" ? "one" : "three"];
  const priceText = price === null ? "" : formatMoney(price, options.currency);
  const spreadName = typed ? t("app.journal.oracle_own") : reading.spread === "season" ? seasonName(kindOf(reading.season), t) : t(reading.spread === "one" ? "app.journal.one" : "app.journal.three");
  const state = refused === "verify" || refused === "failed" ? null : (refused ?? (options.state === "open" ? null : options.state));
  const q = question.trim();
  const canPay = !busy && !state && price !== null; // the question is optional: none gets a general reading
  // Reading order: Majors then Minors for three pairs, as the cards were logged.
  const cards = reading.spread === "one" ? reading.decks[0]?.cards.slice(0, 1) ?? [] : reading.spread === "season" ? reading.decks[0]?.cards ?? [] : [0, 1, 2].flatMap((i) => reading.decks.map((d) => d.cards[i]).filter((c) => c !== undefined));

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!canPay) return;
    if (!user?.emailVerified) return setRefused("verify");
    setBusy(true);
    const res = await postJson<{ url: string }>(`/api/${base}/${encodeURIComponent(id)}/checkout`, { question: q });
    const url = res.ok ? checkoutUrl(res.data.url) : null;
    if (url) return window.location.assign(url);
    setBusy(false);
    const code = (res.data as { error?: string }).error;
    setRefused(code === "support" || code === "paused" || code === "limit" ? code : code === "email_not_verified" ? "verify" : "failed");
  }

  return (
    <form data-page onSubmit={pay} noValidate className="flex page-narrow flex-col gap-[18px]">
      <h1 className="m-0 font-display text-[clamp(1.875rem,7vw,2.5rem)] font-medium leading-tight">{t("app.own.ask_heading")}</h1>
      <div className="flex flex-col gap-2">
        <span className="eyebrow">{base === "season" ? spreadName : t("app.own.ask_cards", { spread: spreadName })}</span>
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {typed
            ? typed.map((c, i) => (
                <li key={i} className="flex items-center gap-2 rounded-xl border border-gold/25 bg-ink px-2.5 py-1.5">
                  <span aria-hidden="true" className="oracle-back block h-8 w-[21px] flex-none rounded-[3px]" />
                  <span className="text-sm">{c.cardName}</span>
                </li>
              ))
            : cards.map((c) => (
                <li key={c.cardId}><CardFace locale={t.locale} id={c.cardId} size="sm" reversed={c.orientation === "reversed"} className="!h-20 !w-[52px]" deck={deckFace(t, reading.deck, c.cardId, art)} /></li>
              ))}
        </ul>
      </div>

      {state === "limit" ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-accent/20 bg-ink p-4">
          <p className="m-0 text-sm leading-relaxed">{t("app.own.ai_limit", { n: String(options.limit) })}</p>
          <a className="btn-ghost" href={`/${base}/${reading.sessionId}`}>{base === "season" ? spreadName : t("app.own.label")}</a>
        </div>
      ) : state ? (
        <AskState state={state} limit={options.limit} resetsAt={options.resetsAt} onEdit={() => setRefused(null)} why={{ checks: options.checks, mode: options.mode, currency: options.currency }} />
      ) : (
        <>
          <div className="field">
            <label htmlFor="own-ask-q">{t("app.ask.question_label")} <span className="font-normal text-muted">{t("app.own.optional")}</span></label>
            <textarea id="own-ask-q" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={280} value={question} aria-describedby="own-ask-q-h" onChange={(e) => setQuestion(e.target.value)} />
            <span id="own-ask-q-h" className="text-xs text-muted">{t("app.own.question_hint")}</span>
            <span className="text-right text-xs text-muted">{question.length} / 280</span>
          </div>
          <div>
            <div className="flex justify-between gap-3 border-t border-accent/10 py-2.5 text-sm">
              <span>{t("app.own.price_row", { spread: spreadName })}</span>
              <span>{priceText}</span>
            </div>
            <p className="m-0 border-t border-accent/10 py-2.5 text-[13px] leading-relaxed text-haze">{t(base === "season" ? "app.season.ask_note" : typed ? "app.own.oracle_ask_note" : "app.own.ask_note")}</p>
          </div>
          {refused ? <p role="alert" className="m-0 text-sm text-error">{refused === "verify" ? t("app.ask.verify_email") : t("app.common.went_wrong")}</p> : null}
          <button type="submit" className="btn-primary" disabled={!canPay}>{busy ? t("app.ask.paying") : t("app.ask.pay_only", { price: priceText })}</button>
        </>
      )}
      <p className="m-0 text-center text-xs text-muted lg:text-left">{t("app.reading.disclaimer")}</p>
    </form>
  );
}
