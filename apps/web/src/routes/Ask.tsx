import type { AskOptions, PauseCheck } from "@astro/app-core/paid/checkout";
import type { ReaderOptions } from "@astro/app-core/paid/reader/checkout";
import { formatMoney } from "@astro/app-core/paid/money";
import { coachQuestion } from "@astro/app-core/paid/coach";
import { postJson } from "@/lib/client";
import { ReviewsSheet } from "@/components/reviews/ReviewsSheet";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle, type T } from "../session";
import { ASK_DRAFT as DRAFT } from "../ask-draft";
import { AskGuidance } from "../guidance/AskGuidance";
import { ReadModeRow, type ReadMode } from "../guidance/ReadMode";
import type { GuidanceChoice, GuidanceSeal } from "@astro/cards";

type Refused = "support" | "paused" | "limit" | "verify" | "failed" | "reader_unavailable" | "guidance" | "oracle_off" | "no_oracle_readers" | null;
/** The way to read and the guidance choice: null until the person touches them, then the remembered ones no longer apply. */
type Draft = { question: string; spread: "one" | "three" | "celtic"; kind: "ai" | "reader"; readerId: string | null; pickedBy: "person" | "reader"; mode: ReadMode | null; guidanceRole: GuidanceSeal | null };
type WithGuidance = { guidance?: { offered: boolean; remembered: GuidanceChoice }; read?: { oracleOffered: boolean; remembered: "tarot" | "oracle" } };
const FOCUS = ["love", "career", "growth", "family", "spiritual", "general"] as const;

/**
 * The question kept in this tab. A question sent to checkout is gone when the person comes back, unless Stripe sent
 * them back cancelled; the spread and reader choices stay either way.
 */
const readDraft = (cancelled: boolean): Draft => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? "null") as Record<string, unknown> | null;
    const keep = !d?.sent || cancelled;
    return {
      question: keep && typeof d?.question === "string" ? d.question.slice(0, 280) : "",
      spread: d?.spread === "one" ? "one" : d?.spread === "celtic" ? "celtic" : "three",
      kind: d?.kind === "reader" ? "reader" : "ai",
      readerId: typeof d?.readerId === "string" && d.readerId.length <= 64 ? d.readerId : null,
      pickedBy: d?.pickedBy === "reader" ? "reader" : "person",
      mode: d?.mode === "tarot" || d?.mode === "oracle" || d?.mode === "both" ? d.mode : null,
      guidanceRole: d?.guidanceRole === "theme" || d?.guidanceRole === "advice" || d?.guidanceRole === "both" ? d.guidanceRole : null
    };
  } catch {
    return { question: "", spread: "three", kind: "ai", readerId: null, pickedBy: "person", mode: null, guidanceRole: null };
  }
};
const saveDraft = (d: Draft, sent = false) => {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(sent ? { ...d, sent } : d));
  } catch {
    /* private mode: the draft just isn't kept */
  }
};

/** Only Stripe's own checkout (or the local stand-in in development) may take the person away to pay. */
export function checkoutUrl(url: unknown): string | null {
  try {
    const u = new URL(String(url));
    return u.protocol === "https:" || u.hostname === "127.0.0.1" || u.hostname === "localhost" ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * The question coach (professional reader plan, Part 2, board 7): a gentle open version of a yes-or-no, "when" or
 * someone-else question. It never blocks; the person can keep their words.
 */
function QuestionCoach({ question, t, onUse }: { question: string; t: T; onUse: (q: string) => void }) {
  const kind = coachQuestion(question);
  if (!kind) return null;
  const suggestion = t(`app.coach.try_${kind}`);
  return (
    <div role="status" data-testid="question-coach" className="flex flex-col gap-2.5 rounded-[14px] border border-accent/30 bg-accent/5 p-3">
      <p className="m-0 text-sm leading-relaxed">{t(`app.coach.${kind}`)}</p>
      <div className="rounded-[10px] border border-dashed border-accent/40 bg-night px-3 py-2.5">
        <span className="block text-xs text-muted">{t("app.coach.try")}</span>
        <span className="text-[15px]">{suggestion}</span>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn-ghost min-h-11 px-4 text-sm" onClick={() => onUse(suggestion)}>{t("app.coach.use")}</button>
        <span className="text-xs text-muted">{t("app.coach.keep")}</span>
      </div>
    </div>
  );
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
    <div className="flex flex-col gap-1 border-t border-[rgb(206_222_255/0.14)] py-4">
      <h2 className="m-0 text-[19px] font-medium">{title}</h2>
      <p className="m-0 leading-relaxed text-haze">{text}</p>
    </div>
  );
  return (
    <div data-page className="flex max-w-[720px] flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h1 className="m-0 font-display text-[40px] font-light leading-[1.12] lg:text-[56px]">{t("app.ask.title")}</h1>
        <p className="m-0 text-[17px] leading-relaxed text-haze">{t("app.ask.lede")}</p>
      </div>
      <div>
        {option(t("app.ask.ai_title"), t("app.ask.ai_text"))}
        {option(t("app.ask.reader_title"), t("app.ask.reader_text"))}
      </div>
      <div className="flex flex-col gap-3">
        <a href="/sign-up" className="btn-primary min-h-[56px] lg:self-start lg:px-10">{t("app.ask.guest_cta")}</a>
        <p className="m-0 text-[15px] text-haze">{t("app.ask.guest_note")}</p>
      </div>
    </div>
  );
}

function AskForm() {
  const { t, user } = useSession();
  const [sp] = useSearchParams();
  const cancelled = sp.get("cancelled") === "1";
  const ai = useData<AskOptions & WithGuidance>("/api/ask/options");
  const readers = useData<ReaderOptions & WithGuidance>("/api/ask/options?kind=reader");
  // The landing page's "AI reading" and "Real reader" panels link here with ?kind=ai or ?kind=reader.
  const [draft, setDraft] = useState((): Draft => {
    const d = readDraft(cancelled);
    const kind = sp.get("kind");
    return kind === "ai" || kind === "reader" ? { ...d, kind } : d;
  });
  const [reviewsOf, setReviewsOf] = useState<{ id: string; displayName: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<Refused>(null);
  useEffect(() => saveDraft(draft), [draft]);
  if (ai.error) return <Failed error={ai.error} />;
  if (!ai.data) return <Loading />;
  const reader = readers.data;
  // Read with (spec 2026-12-20 §4, board W6): only the ways offered. Tarot + Oracle is Ask's guidance card; Oracle is
  // Astro Oracle cards alone. Remembered: Oracle as last bought, else Tarot + Oracle when a guidance card was.
  const gOffer = ai.data.guidance;
  const read = ai.data.read;
  const modes: ReadMode[] = ["tarot", ...(read?.oracleOffered ? (["oracle"] as const) : []), ...(gOffer?.offered ? (["both"] as const) : [])];
  const rememberedMode: ReadMode = read?.remembered === "oracle" ? "oracle" : (gOffer?.remembered ?? "none") !== "none" ? "both" : "tarot";
  const mode: ReadMode = [draft.mode, rememberedMode].find((m): m is ReadMode => m !== null && modes.includes(m)) ?? "tarot";
  const oracle = mode === "oracle";
  // Oracle readings go only to readers who read oracle cards; with none taking requests, only the AI reading is offered.
  const oracleReaders = reader?.readers.filter((r) => r.readsOracle) ?? [];
  const readerClosed = oracle && reader?.state === "open" && oracleReaders.length === 0;
  const isReader = draft.kind === "reader" && reader !== null && !readerClosed;
  const data: AskOptions | ReaderOptions = isReader ? reader : ai.data;
  // A chosen reader who's no longer listed (stopped taking requests), or reads tarot only for an Oracle reading, falls back to any reader.
  const chosen = isReader && draft.readerId && reader.readers.some((r) => r.id === draft.readerId && (!oracle || r.readsOracle)) ? draft.readerId : null;
  const pickedBy = oracle ? "person" : draft.pickedBy;
  // The Celtic Cross (professional reader plan, Part 5): AI tarot readings only, once the owner sets its price.
  const celticOffered = !isReader && mode === "tarot" && (ai.data.prices.celtic ?? null) !== null;
  const spread = draft.spread === "celtic" && !celticOffered ? "three" : draft.spread;

  // Paused, limit and support replace the pay button; a failed attempt shows a message above it, so it can be retried.
  const soft = refused === "verify" || refused === "failed" || refused === "reader_unavailable" || refused === "guidance" || refused === "oracle_off" || refused === "no_oracle_readers";
  const state: Refused = soft ? null : (refused ?? (data.state === "open" ? null : data.state));
  const price = (data.prices as Record<string, number | null | undefined>)[spread] ?? null;
  const priceText = price === null ? "" : formatMoney(price, data.currency);
  const question = draft.question.trim();
  const canPay = !busy && !state && question.length > 0 && price !== null;
  const hours = reader ? String(reader.deadlineHours) : "48";

  // The guidance card (board G5), with Tarot + Oracle: AI readings always; a chosen reader only if they read oracle
  // cards; never "any reader".
  const chosenReader = chosen && reader ? reader.readers.find((r) => r.id === chosen) : undefined;
  const gRole: GuidanceSeal = draft.guidanceRole ?? (gOffer?.remembered === "theme" || gOffer?.remembered === "both" ? gOffer.remembered : "advice");
  const gMode = mode !== "both" ? null : !isReader ? "ai" : !chosenReader ? "none_any" : !chosenReader.readsOracle ? "none_reader" : draft.pickedBy === "reader" ? "reader_first" : "reader_last";
  const withGuidance = gMode === "ai" || gMode === "reader_first" || gMode === "reader_last";
  // A reader's One card has no role yet (the reader sets it); Two cards are Both.
  const guidanceBody = withGuidance ? { guidance: { role: isReader ? (gRole === "both" ? "both" : null) : gRole } } : {};

  async function pay() {
    if (!canPay) return;
    if (!user?.emailVerified) return setRefused("verify");
    setBusy(true);
    const service = oracle ? { service: "oracle" } : {};
    const body = isReader ? { question, spread, kind: "reader", readerId: chosen, pickedBy, ...guidanceBody, ...service } : { question, spread, ...guidanceBody, ...service };
    const res = await postJson<{ url: string }>("/api/ask", body);
    const url = res.ok ? checkoutUrl(res.data.url) : null;
    if (url) {
      saveDraft(draft, true);
      return window.location.assign(url);
    }
    setBusy(false);
    const code = (res.data as { error?: string }).error;
    if (code === "reader_unavailable") setDraft((d) => ({ ...d, readerId: null }));
    setRefused(code === "support" || code === "paused" || code === "limit" || code === "reader_unavailable" || code === "oracle_off" || code === "no_oracle_readers" ? code : code === "email_not_verified" ? "verify" : code?.startsWith("guidance_") ? "guidance" : "failed");
  }

  const money = (o: AskOptions | ReaderOptions | null | undefined) => {
    const p = o ? ((o.prices as Record<string, number | null | undefined>)[spread] ?? null) : null;
    return o && p !== null ? formatMoney(p, o.currency) : undefined;
  };
  const spreadButton = (s: "one" | "three" | "celtic") => {
    const p = (data.prices as Record<string, number | null | undefined>)[s] ?? null;
    return (
      <button key={s} type="button" role="radio" aria-checked={spread === s} onClick={() => setDraft((d) => ({ ...d, spread: s }))} className="word-tab spread-word">
        <span>{t(s === "celtic" ? "app.spreads.celtic_title" : s === "one" ? "app.ask.spread_one" : oracle ? "app.oracle.three_title" : "app.ask.spread_three")}</span>
        {p !== null ? <small>{formatMoney(p, data.currency)}</small> : null}
      </button>
    );
  };

  const blocked = state === "support" || state === "paused" || state === "limit" ? <AskState state={state} limit={data.limit} resetsAt={data.resetsAt} onEdit={() => setRefused(null)} reader={isReader} why={{ checks: data.checks, mode: data.mode, currency: data.currency }} /> : null;
  const payArea = blocked ?? (
    <div className="flex flex-col gap-3">
      {data.mode === "test" ? (
        <p role="note" className="m-0 rounded-xl border border-accent/40 bg-accent/10 px-3.5 py-2.5 text-sm leading-relaxed">
          {t("app.ask.test_mode")}
        </p>
      ) : null}
      {soft ? (
        <p role="alert" className="m-0 text-sm text-error">
          {refused === "verify"
            ? t("app.ask.verify_email")
            : refused === "reader_unavailable"
              ? t("app.ask.reader_unavailable")
              : refused === "guidance"
                ? t("app.guidance.ask_refused")
                : refused === "oracle_off"
                  ? t("app.oracle.off")
                  : refused === "no_oracle_readers"
                    ? t("app.oracle.ask_no_readers")
                    : t("app.common.went_wrong")}
        </p>
      ) : null}
      <button type="button" className="btn-primary" disabled={!canPay} onClick={() => void pay()} aria-busy={busy || undefined}>
        {busy ? t("app.ask.paying") : isReader && pickedBy === "reader" ? t("app.ask.pay_only", { price: priceText }) : t("app.ask.pay", { price: priceText })}
      </button>
      <p className="m-0 text-center text-sm leading-relaxed text-haze lg:text-left">{isReader ? t("app.ask.reader_privacy") : t("app.ask.pay_note")}</p>
    </div>
  );

  return (
    <div data-page className="flex flex-col gap-6">
      <h1 className="m-0 max-w-[12ch] font-display text-[40px] font-light leading-[1.12] lg:max-w-none lg:text-[56px]">{t("app.ask.form_title")}</h1>
      {cancelled && !refused ? (
        <p role="status" className="m-0 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm leading-relaxed">
          {t("app.ask.cancelled")}
        </p>
      ) : null}
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:items-start">
        <section aria-label={t("app.ask.form_title")} className="flex flex-col gap-6">
          <div className="flex flex-col gap-2.5">
            <label htmlFor="ask-q" className="sr-only">{t("app.ask.question_label")}</label>
            <textarea
              id="ask-q"
              className="question"
              placeholder={t("app.ask.question_label")}
              rows={3}
              maxLength={280}
              value={draft.question}
              onChange={(e) => {
                setDraft((d) => ({ ...d, question: e.target.value }));
                if (refused === "support" || refused === "failed") setRefused(null);
              }}
            />
            <span className="flex justify-between gap-3 text-[15px] leading-snug text-haze">
              <span>{t("app.ask.question_hint")} <a href="/how-we-read">{t("app.how.meta")}</a></span>
              <span className="flex-none">{t("app.ask.count", { n: String(draft.question.length) })}</span>
            </span>
            <QuestionCoach question={draft.question} t={t} onUse={(q) => setDraft((d) => ({ ...d, question: q }))} />
          </div>
          {modes.length > 1 ? (
            <div className="ask-row">
              <span>{t("app.read.label")}</span>
              <ReadModeRow t={t} modes={modes} mode={mode} onPick={(m) => (setDraft((d) => ({ ...d, mode: m })), setRefused(null))} />
            </div>
          ) : null}
          <fieldset className="choice-list">
            <legend className="sr-only">{t("app.ask.who_label")}</legend>
            <Choice name="who" on={!isReader} onSelect={() => (setDraft((d) => ({ ...d, kind: "ai" })), setRefused(null))} title={t("app.ask.ai_title")} sub={t("app.ask.ai_time")} aside={money(ai.data)}>
              {!isReader ? <span className="text-[15px] leading-relaxed text-haze">{t("app.ask.ai_text")}</span> : null}
            </Choice>
            <Choice
              name="who"
              on={isReader}
              disabled={!reader || readerClosed}
              onSelect={() => (setDraft((d) => ({ ...d, kind: "reader" })), setRefused(null))}
              title={t("app.ask.reader_title")}
              sub={reader?.state === "paused" ? t("app.ask.soon") : t("app.ask.reader_time", { hours })}
              aside={reader?.state === "paused" ? undefined : money(reader)}
            >
              {isReader ? <span className="text-[15px] leading-relaxed text-haze">{t("app.ask.reader_choice_text")}</span> : null}
              {readerClosed ? <span className="text-[15px] leading-relaxed text-haze">{t("app.oracle.ask_no_readers")}</span> : null}
            </Choice>
          </fieldset>
          {isReader && reader.readers.length ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="mb-2.5 p-0 text-[17px] font-medium text-moon">{t("app.ask.which_reader")}</legend>
              <ReaderButton on={chosen === null} onClick={() => setDraft((d) => ({ ...d, readerId: null }))} mark={<Star />} name={t(oracle ? "app.oracle.ask_any_reader" : "app.ask.any_reader")} text={t(oracle ? "app.oracle.ask_any_reader_text" : "app.ask.any_reader_text")} focus={[]} />
              {reader.readers.map((r) => (
                <div key={r.id} className="flex flex-col gap-1">
                  <ReaderButton
                    on={chosen === r.id}
                    tarotOnly={oracle && !r.readsOracle}
                    onClick={() => (setDraft((d) => ({ ...d, readerId: r.id })), setRefused(null))}
                    mark={r.displayName.slice(0, 1).toUpperCase()}
                    name={r.displayName}
                    rating={r.rating ? t("app.reviews.rating", { average: r.rating.average.toFixed(1), count: String(r.rating.count) }) : t("app.reviews.new_reader")}
                    text={r.bio}
                    focus={r.focus}
                    languages={r.languages}
                    oracle={(Boolean(gOffer?.offered) || oracle) && r.readsOracle}
                  />
                  {r.rating ? (
                    <button type="button" className="min-h-11 self-start px-1 text-sm text-accent underline-offset-4 hover:underline" onClick={() => setReviewsOf(r)}>
                      {t("app.reviews.read")}
                    </button>
                  ) : null}
                </div>
              ))}
              {reviewsOf ? <ReviewsSheet readerId={reviewsOf.id} name={reviewsOf.displayName} open onClose={() => setReviewsOf(null)} /> : null}
              <span className="text-xs text-muted">{t("app.ask.readers_note")}</span>
            </fieldset>
          ) : null}
          {isReader && !oracle ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="mb-2.5 p-0 text-[17px] font-medium text-moon">{t("app.ask.who_picks")}</legend>
              <div className="grid grid-cols-2 gap-2">
                <Choice name="pick" compact on={draft.pickedBy === "person"} onSelect={() => setDraft((d) => ({ ...d, pickedBy: "person" }))} title={t("app.ask.i_pick")}>
                  <span className="text-xs leading-relaxed text-haze">{t("app.ask.i_pick_text")}</span>
                </Choice>
                <Choice name="pick" compact on={draft.pickedBy === "reader"} onSelect={() => setDraft((d) => ({ ...d, pickedBy: "reader" }))} title={t("app.ask.reader_picks")}>
                  <span className="text-xs leading-relaxed text-haze">{t("app.ask.reader_picks_text")}</span>
                </Choice>
              </div>
              <span className="text-xs text-muted">{t("app.ask.picks_note")}</span>
            </fieldset>
          ) : null}
          <div className="flex flex-col gap-2">
            <div className="ask-row">
              <span id="ask-spread">{t("app.ask.spread_label")}</span>
              <div role="radiogroup" aria-labelledby="ask-spread" className="flex">
                {spreadButton("one")}
                {spreadButton("three")}
                {celticOffered ? spreadButton("celtic") : null}
              </div>
            </div>
            {oracle ? <span className="text-sm text-haze">{t("app.oracle.ask_price_note")}</span> : null}
            <span className="text-sm text-muted">{t("app.ask.currency_note")}</span>
          </div>
          {oracle ? <p data-testid="ask-oracle-note" className="m-0 rounded-xl border border-gold/25 bg-ink px-3.5 py-3 text-[13px] leading-relaxed text-haze">{t(isReader ? "app.oracle.ask_reader_note" : "app.oracle.ask_ai_note")}</p> : null}
          {gMode ? (
            <AskGuidance
              t={t}
              mode={gMode}
              readerName={chosenReader?.displayName ?? ""}
              role={gRole}
              onRole={(r) => setDraft((d) => ({ ...d, guidanceRole: r }))}
            />
          ) : null}
          {isReader ? (
            <p className="m-0 flex gap-2.5 rounded-xl border border-accent/15 bg-ink px-3.5 py-3 text-xs leading-relaxed text-haze">
              <Clock />
              <span>{t("app.ask.reader_timing", { hours })}</span>
            </p>
          ) : null}
          <div className="lg:hidden">{payArea}</div>
        </section>
        <aside aria-labelledby="ask-sum" className="flex flex-col gap-4 lg:panel lg:sticky lg:top-[100px] lg:p-6">
          <h2 id="ask-sum" className="m-0 hidden font-display text-[28px] font-light lg:block">
            {t("app.ask.summary_title")}
          </h2>
          <dl className="m-0 hidden lg:block">
            {[
              [t("app.ask.summary_by"), isReader ? (reader.readers.find((r) => r.id === chosen)?.displayName ?? t("app.ask.summary_by_reader")) : t("app.ask.summary_by_ai")],
              ...(modes.length > 1 ? [[t("app.read.label"), t(`app.read.${mode}`)]] : []),
              [t("app.ask.summary_spread"), t(oracle ? (spread === "one" ? "app.oracle.ask_summary_one" : "app.oracle.ask_summary_three") : spread === "celtic" ? "app.spreads.celtic_sub" : spread === "one" ? "app.ask.summary_cards_one" : "app.ask.summary_cards_three")],
              ...(gMode ? [[t("app.guidance.title"), !withGuidance ? t("app.guidance.none") : gRole === "both" ? t(isReader ? "app.guidance.ask_summary_two" : "app.guidance.both") : isReader ? t("app.guidance.ask_summary_reader") : t(gRole === "theme" ? "app.guidance.theme" : "app.guidance.advice")]] : []),
              [t("app.ask.summary_time"), isReader ? t("app.ask.summary_reader_time", { hours }) : t("app.ask.summary_time_value")],
              [t("app.ask.summary_price"), priceText]
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-accent/10 py-2.5 text-sm last:border-0">
                <dt className="text-muted">{k}</dt>
                <dd className="m-0 text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="hidden lg:block">{payArea}</div>
          <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ask.safety")}</p>
          {isReader ? null : <p className="m-0 text-sm leading-relaxed text-muted">{t("app.ask.privacy")}</p>}
        </aside>
      </div>
    </div>
  );
}

/**
 * One option of a radio group: a ruled line with its round mark, a line under the name, and the price at the end; `compact`
 * ones are small boxes set side by side.
 */
export function Choice({ name, on, onSelect, title, sub, aside, disabled, compact, children }: { name: string; on: boolean; onSelect: () => void; title: string; sub?: string; aside?: string; disabled?: boolean; compact?: boolean; children?: React.ReactNode }) {
  if (!compact)
    return (
      <label className={`choice ${disabled ? "opacity-55" : "cursor-pointer"}`}>
        <input type="radio" name={name} checked={on} disabled={disabled} onChange={onSelect} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-[19px] font-medium leading-snug">{title}</span>
            {aside ? <span className="flex-none font-medium">{aside}</span> : null}
          </span>
          {sub ? <span className="text-[15px] leading-snug text-haze">{sub}</span> : null}
          {children}
        </span>
      </label>
    );
  return (
    <label className={`relative flex h-full flex-col gap-1.5 rounded-2xl border px-3.5 py-3 ${on ? "border-moon" : "border-[rgb(206_222_255/0.2)]"} ${disabled ? "opacity-55" : "cursor-pointer"} has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
      <input type="radio" name={name} checked={on} disabled={disabled} onChange={onSelect} className="sr-only" />
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-[16px] font-medium">{title}</span>
        {aside ? <span className="text-right text-sm text-haze">{aside}</span> : null}
      </span>
      {children}
    </label>
  );
}

/** A reader to choose (or "any reader"). The bio is the owner-approved text, shown as plain text. */
// Each language named in itself, as on the language switch.
const LANGUAGE_NAMES: Record<string, string> = { en: "English", zh: "中文" };

export function ReaderButton({ on, onClick, mark, name, rating, text, focus, languages = [], oracle = false, tarotOnly = false }: { on: boolean; onClick: () => void; mark: React.ReactNode; name: string; rating?: string; text: string; focus: string[]; languages?: string[]; oracle?: boolean; /** An Oracle reading: this reader reads tarot only, so can't be chosen (board W6). */ tarotOnly?: boolean }) {
  const { t } = useSession();
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={tarotOnly}
      onClick={onClick}
      className={`flex min-h-16 w-full items-start gap-3 rounded-2xl border bg-transparent p-3 text-left text-moon ${tarotOnly ? "cursor-not-allowed border-dashed border-accent/20 opacity-55" : on ? "border-moon" : "border-[rgb(206_222_255/0.2)]"}`}
    >
      <span aria-hidden="true" className={`flex size-10 flex-none items-center justify-center rounded-full font-display text-xl ${on ? "bg-moon text-night" : "bg-nebula text-moon"}`}>
        {mark}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{name}</span>
          {oracle ? <span className="rounded-full border border-gold/50 px-2 py-0.5 text-sm text-gold">{t("app.guidance.ask_oracle_tag")}</span> : null}
        </span>
        {tarotOnly ? <span className="text-[13px] text-haze">{t("app.oracle.ask_tarot_only")}</span> : null}
        {rating ? <span className="text-xs text-accent">{rating}</span> : null}
        {text ? <span className="text-[13px] leading-relaxed text-haze">{text}</span> : null}
        {languages.length ? <span className="text-xs text-haze">{t("app.ask.reads_in", { languages: languages.map((l) => LANGUAGE_NAMES[l] ?? l).join(" · ") })}</span> : null}
        {focus.length ? (
          <span className="flex flex-wrap gap-1.5">
            {focus.filter((f): f is (typeof FOCUS)[number] => (FOCUS as readonly string[]).includes(f)).map((f) => (
              <span key={f} className="rounded-full border border-accent/20 px-2.5 py-0.5 text-xs text-haze">
                {t(`app.reader.focus_${f}`)}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export const Star = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2l1.8 7.2L21 12l-7.2 1.8L12 21l-1.8-7.2L3 12l7.2-1.8z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);
const Clock = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" className="mt-px flex-none">
    <circle cx="12" cy="12" r="9" fill="none" stroke="#A9B4C8" strokeWidth="1.6" />
    <path d="M12 7v5l3 2" fill="none" stroke="#A9B4C8" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);

/** What replaces the pay button when the person can't pay (mockup P2). */
export function AskState({ state, limit, resetsAt, onEdit, reader = false, why }: { state: "support" | "paused" | "limit"; limit: number; resetsAt: string; onEdit: () => void; reader?: boolean; why?: Why }) {
  const { t, user } = useSession();
  const zone = user?.timeZone ?? "UTC";
  if (state === "support")
    return (
      <div className="flex flex-col gap-3 rounded-2xl border border-accent/20 bg-ink p-4">
        <h2 className="m-0 font-display text-2xl font-light">{t("app.ask.support_title")}</h2>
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
      <div className="flex flex-col gap-3 rounded-2xl border border-accent/20 bg-ink p-4">
        <h2 className="m-0 font-display text-2xl font-light">{t("app.ask.limit_title", { n: String(limit) })}</h2>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.ask.limit_text", { time: `${time} on ${new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: zone }).format(new Date(resetsAt))}` })}</p>
        <a className="btn-ghost" href="/journal">
          {t("app.ask.limit_button")}
        </a>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-accent/20 bg-ink p-4">
      <h2 className="m-0 font-display text-2xl font-light">{t(reader ? "app.ask.reader_paused_title" : "app.ask.paused_title")}</h2>
      <p className="m-0 text-sm leading-relaxed text-haze">{t(reader ? "app.ask.reader_paused_text" : "app.ask.paused_text")}</p>
      {why?.checks ? <WhyPaused {...why} checks={why.checks} reader={reader} /> : null}
    </div>
  );
}

type Why = { checks?: PauseCheck[]; mode: "test" | "live"; currency: string };

/** Staff only (the server sends the list to staff alone): each thing a paid reading needs, met or not, with the fix. */
const dollars = (micro = 0) => `$${(micro / 1_000_000).toFixed(2)}`;

function WhyPaused({ checks, mode, currency, reader }: Required<Why> & { reader: boolean }) {
  const { t } = useSession();
  const m = t(mode === "live" ? "app.ask.why_live" : "app.ask.why_test");
  const M = mode.toUpperCase();
  const text: Record<PauseCheck["id"], [string, string?]> = {
    mode: [t("app.ask.why_mode", { mode: m })],
    keys: [t("app.ask.why_keys", { mode: m, worker: "astro-api" }), t("app.ask.why_keys_fix", { key: `STRIPE_${M}_SECRET_KEY`, hook: `STRIPE_${M}_WEBHOOK_SECRET`, worker: "astro-api" })],
    prices: [t("app.ask.why_prices", { mode: m, currency: currency.toUpperCase() }), t("app.ask.why_prices_fix", { mode: m })],
    on_sale: [t(reader ? "app.ask.why_on_sale_reader" : "app.ask.why_on_sale_ai"), t("app.ask.why_on_sale_fix")],
    ai: [t("app.ask.why_ai"), t("app.ask.why_ai_fix")],
    safety: [t("app.ask.why_safety"), t("app.ask.why_safety_fix")],
    cap: [t("app.ask.why_cap"), t("app.ask.why_cap_fix", { spent: dollars(checks.find((c) => c.id === "cap")?.spent), cap: dollars(checks.find((c) => c.id === "cap")?.cap) })],
    readers: [t("app.ask.why_readers"), t("app.ask.why_readers_fix")]
  };
  return (
    <section aria-label={t("app.ask.why_title")} className="rounded-xl border border-dashed border-accent/35 px-3.5 py-3">
      <p className="m-0 text-xs font-semibold">
        {t("app.ask.why_title")} <span className="font-normal text-muted">· {t("app.ask.why_staff")}</span>
      </p>
      <ul className="m-0 mt-1 flex list-none flex-col p-0">
        {checks.map(({ id, ok }) => (
          <li key={id} className="flex items-start gap-2.5 border-t border-white/5 py-2 text-sm first:border-t-0">
            <span aria-hidden="true" className={`mt-0.5 flex-none ${ok ? "text-[#7FD9B5]" : "text-[#F0997B]"}`}>{ok ? "✓" : "✕"}</span>
            <span>
              <span className="sr-only">{t(ok ? "app.ask.why_done" : "app.ask.why_missing")} </span>
              {text[id][0]}
              {!ok && text[id][1] ? <span className="block text-xs text-muted">{text[id][1]}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
