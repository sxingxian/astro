import { formatMoney } from "@astro/app-core/paid/money";
import type { ReaderCard } from "@astro/app-core/paid/reader/checkout";
import { ReviewsSheet } from "@/components/reviews/ReviewsSheet";
import { palaceText, ziweiLibrary, zwNames } from "@astro/meanings/ziwei";
import { BRANCHES, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { useMemo, useState } from "react";
import { localTimeZone, postJson } from "@/lib/client";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { localToday, monthNow, readingDetail } from "../ziwei/compute";
import { AskState, Choice, ReaderButton, Star } from "./Ask";

// Z6: decade, this year or a question, read from the saved chart by AI (Part C2) or a real Zi Wei reader (Part D2);
// and the whole chart (Part 4), offered only once a price is set for it.
type Scope = "decade" | "year" | "question" | "chart" | "pair";
type State = "open" | "paused" | "limit" | "no_chart";
interface Options {
  currency: "sgd" | "usd";
  prices: Record<Scope, number | null>;
  state: State;
  limit: number;
  resetsAt: string;
  reader: { prices: Record<Scope, number | null>; state: State; readers: ReaderCard[]; deadlineHours: number; limit: number };
}
interface Me {
  profile: { birth: StoredBirth; chart: ZiweiChart } | null;
}

export default function ZiweiAsk() {
  const { t, user } = useSession();
  useTitle(t("app.chart.ask_meta"));
  const { data: options, error } = useData<Options>("/api/ziwei/ask");
  const { data: me } = useData<Me>("/api/ziwei/me");
  const [picked, setScope] = useState<Scope>(() => {
    const q = new URLSearchParams(window.location.search).get("scope");
    return q === "year" || q === "question" || q === "chart" || q === "pair" ? q : "decade";
  });
  // ?person=<id> (Part 7): a Together reading of your chart and one you keep. Only the two charts are sent.
  const personId = new URLSearchParams(window.location.search).get("person");
  const { data: kept } = useData<{ people: { id: string; label: string }[] }>(personId ? "/api/ziwei/people" : null);
  const person = personId ? (kept?.people.find((p) => p.id === personId) ?? null) : null;
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<"ai" | "reader">("ai");
  const [readerId, setReaderId] = useState<string | null>(null);
  const [reviewsOf, setReviewsOf] = useState<ReaderCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<"support" | "paused" | "limit" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const chart = me?.profile?.chart ?? null;
  const tz = user?.timeZone ?? localTimeZone();
  const now = useMemo(() => {
    if (!chart) return null;
    try {
      return monthNow(chart, localToday(tz)).timing;
    } catch {
      return null;
    }
  }, [chart, tz]);
  if (error) return <Failed error={error} />;
  if (!options || !me || (personId && !kept)) return <Loading />;

  // The whole chart shows only when an AI or reader price is set for it; otherwise the screen is as before.
  const together = person !== null && options.prices.pair !== null;
  const scopes: Scope[] = together ? ["pair"] : options.prices.chart !== null || options.reader.prices.chart !== null ? ["chart", "decade", "year", "question"] : ["decade", "year", "question"];
  const scope: Scope = scopes.includes(picked) ? picked : scopes[0]!;
  const lib = ziweiLibrary(t.locale === "zh" ? "zh" : "en");
  const palaceOf = (b: (typeof BRANCHES)[number]) => (chart ? palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name : "");
  const note =
    scope === "decade" && now
      ? t("app.chart.scope_decade_note", { from: String(now.decade.range[0]), to: String(now.decade.range[1]), palace: palaceOf(now.decade.branch) })
      : scope === "year" && now
        ? t("app.chart.scope_year_note", { year: zwNames(lib, t.locale === "zh" ? "zh" : "en").stemBranch(now.year.stem, now.year.yearBranch), palace: palaceOf(now.year.branch) })
        : scope === "chart"
          ? t("app.chart.scope_chart_note")
          : scope === "pair" && person
            ? t("app.chart.scope_pair_note", { name: person.label })
          : t("app.chart.scope_question_note");
  // A Together reading is AI only for now.
  const byReader = kind === "reader" && scope !== "pair";
  const sold = byReader ? options.reader : options;
  // A chosen reader who's no longer listed falls back to any Zi Wei reader.
  const chosen = readerId && options.reader.readers.some((r) => r.id === readerId) ? readerId : null;
  const price = sold.prices[scope];
  const state = refused ?? (sold.state === "no_chart" || sold.state === "open" ? null : sold.state);

  const pay = async () => {
    if (!now || (scope === "question" && !question.trim())) return;
    setBusy(true);
    setFailed(null);
    const res = await postJson<{ url?: string; error?: string }>("/api/ziwei/checkout", { scope, question: scope === "question" ? question : "", timing: { decade: now.decade, year: now.year }, detail: chart ? readingDetail(chart, now.lunar.year) : null, kind, readerId: byReader ? chosen : null, personId: scope === "pair" ? personId : null });
    if (res.ok && res.data.url) return window.location.assign(res.data.url);
    setBusy(false);
    const code = res.data.error;
    if (code === "support" || code === "paused" || code === "limit") return setRefused(code);
    if (code === "reader_gone") return (setReaderId(null), setFailed(t("app.ziwei_reader.reader_gone")));
    setFailed(t(code === "email_not_verified" ? "app.ask.verify_email" : code === "no_chart" ? "app.chart.ask_no_chart" : "app.chart.ask_failed"));
  };

  return (
    <div data-page className="flex page-narrow flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{t("app.chart.ask_eyebrow")}</p>
        <h1 className="m-0 font-display text-4xl font-medium">{t("app.chart.ask_title")}</h1>
      </div>
      {options.state === "no_chart" || !chart ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm text-haze">{t("app.chart.ask_no_chart")}</p>
          <a href="/chart" className="btn-primary self-start px-6">{t("app.chart.build")}</a>
        </div>
      ) : (
        <>
          <div className="field">
            <span className="text-sm font-semibold text-haze">{t("app.chart.ask_what")}</span>
            <div role="radiogroup" aria-label={t("app.chart.ask_what")} className={`glass grid gap-0.5 p-[3px] ${scopes.length === 4 ? "grid-cols-2 rounded-[22px] sm:grid-cols-4 sm:rounded-full" : scopes.length === 1 ? "grid-cols-1 rounded-full" : "grid-cols-3 rounded-full"}`}>
              {scopes.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={s === scope} onClick={() => (setScope(s), setRefused(null))} className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${s === scope ? "glass-lens" : "bg-transparent"}`}>
                  {t(`app.chart.scope_${s}`)}
                </button>
              ))}
            </div>
            <p className="m-0 text-[13px] leading-relaxed text-haze">{note}</p>
          </div>
          {scope === "question" ? (
            <div className="field">
              <label htmlFor="zw-q">{t("app.chart.ask_question")}</label>
              <textarea id="zw-q" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={280} value={question} onChange={(e) => (setQuestion(e.target.value), setRefused(null))} />
            </div>
          ) : null}
          {scope === "pair" ? null : <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
            <legend className="mb-2.5 p-0 text-sm font-semibold text-haze">{t("app.ask.who_label")}</legend>
            <Choice name="zw-who" on={!byReader} onSelect={() => (setKind("ai"), setRefused(null), setFailed(null))} title={t("app.ask.ai_title")} aside={t("app.ask.ai_time")} />
            <Choice
              name="zw-who"
              on={byReader}
              disabled={options.reader.state === "paused"}
              onSelect={() => (setKind("reader"), setRefused(null), setFailed(null))}
              title={t("app.chart.ask_reader_title")}
              aside={options.reader.state === "paused" ? t("app.ask.soon") : t("app.ask.reader_time", { hours: String(options.reader.deadlineHours) })}
            >
              {byReader ? <span className="text-sm leading-relaxed text-haze">{t("app.ziwei_reader.ask_reader_text")}</span> : null}
            </Choice>
          </fieldset>}
          {byReader && options.reader.readers.length ? (
            <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
              <legend className="mb-2 p-0 text-sm font-semibold text-haze">{t("app.ask.which_reader")}</legend>
              <ReaderButton on={chosen === null} onClick={() => setReaderId(null)} mark={<Star />} name={t("app.ziwei_reader.any")} text={t("app.ziwei_reader.any_text")} focus={[]} />
              {options.reader.readers.map((r) => (
                <div key={r.id} className="flex flex-col gap-1">
                  <ReaderButton
                    on={chosen === r.id}
                    onClick={() => (setReaderId(r.id), setFailed(null))}
                    mark={r.displayName.slice(0, 1).toUpperCase()}
                    name={r.displayName}
                    rating={r.rating ? t("app.reviews.rating", { average: r.rating.average.toFixed(1), count: String(r.rating.count) }) : t("app.reviews.new_reader")}
                    text={r.bio}
                    focus={r.focus}
                    languages={r.languages}
                  />
                  {r.rating ? (
                    <button type="button" className="min-h-11 self-start px-1 text-sm text-accent underline-offset-4 hover:underline" onClick={() => setReviewsOf(r)}>
                      {t("app.reviews.read")}
                    </button>
                  ) : null}
                </div>
              ))}
              {reviewsOf ? <ReviewsSheet readerId={reviewsOf.id} name={reviewsOf.displayName} open onClose={() => setReviewsOf(null)} /> : null}
              <span className="text-xs text-muted">{t("app.ziwei_reader.readers_note")}</span>
            </fieldset>
          ) : null}
          <div className="flex items-start gap-3 rounded-2xl border border-nebula bg-ink px-4 py-3">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none text-accent"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" /><path d="M9 12l2 2 4-4" /></svg>
            <p className="m-0 text-[13px] leading-relaxed text-haze">{t(byReader ? "app.ziwei_reader.sees" : "app.chart.ask_ai_note")}</p>
          </div>
          {state ? (
            <AskState state={state} limit={sold.limit} resetsAt={options.resetsAt} reader={byReader} onEdit={() => (setRefused(null), setQuestion(""))} />
          ) : (
            <div className="flex flex-col gap-2.5">
              {price !== null ? (
                <div className="flex justify-between text-sm text-haze">
                  <span>{t(`app.chart.ask_name_${scope}`)}</span>
                  <span className="text-moon">{formatMoney(price, options.currency)}</span>
                </div>
              ) : null}
              {failed ? <p role="alert" className="m-0 text-sm text-error">{failed}</p> : null}
              <button type="button" disabled={busy || price === null || !now || (scope === "question" && !question.trim())} onClick={() => void pay()} className="btn-primary min-h-12">
                {t("app.chart.pass_buy")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
