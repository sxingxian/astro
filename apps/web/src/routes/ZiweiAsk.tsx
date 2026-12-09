import { formatMoney } from "@astro/app-core/paid/money";
import { palaceText, ziweiLibrary } from "@astro/meanings/ziwei";
import { BRANCH_ZH, BRANCHES, STEM_ZH, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { useMemo, useState } from "react";
import { localTimeZone, postJson } from "@/lib/client";
import { Failed, Loading, useData } from "../data";
import { useSession, useTitle } from "../session";
import { localToday, monthNow } from "../ziwei/compute";
import { AskState } from "./Ask";

// Z6, AI readings (Part C2): decade, this year or a question, read from the saved chart. Real readers come in Part D.
type Scope = "decade" | "year" | "question";
interface Options {
  currency: "sgd" | "usd";
  prices: Record<Scope, number | null>;
  state: "open" | "paused" | "limit" | "no_chart";
  limit: number;
  resetsAt: string;
}
interface Me {
  profile: { birth: StoredBirth; chart: ZiweiChart } | null;
}

export default function ZiweiAsk() {
  const { t, user } = useSession();
  useTitle(t("app.chart.ask_meta"));
  const { data: options, error } = useData<Options>("/api/ziwei/ask");
  const { data: me } = useData<Me>("/api/ziwei/me");
  const [scope, setScope] = useState<Scope>(() => {
    const q = new URLSearchParams(window.location.search).get("scope");
    return q === "year" || q === "question" ? q : "decade";
  });
  const [question, setQuestion] = useState("");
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
  if (!options || !me) return <Loading />;

  const lib = ziweiLibrary(t.locale === "zh" ? "zh" : "en");
  const palaceOf = (b: (typeof BRANCHES)[number]) => (chart ? palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name : "");
  const note =
    scope === "decade" && now
      ? t("app.chart.scope_decade_note", { from: String(now.decade.range[0]), to: String(now.decade.range[1]), palace: palaceOf(now.decade.branch) })
      : scope === "year" && now
        ? t("app.chart.scope_year_note", { year: `${STEM_ZH[now.year.stem]}${BRANCH_ZH[now.year.yearBranch]}`, palace: palaceOf(now.year.branch) })
        : t("app.chart.scope_question_note");
  const price = options.prices[scope];
  const state = refused ?? (options.state === "no_chart" ? null : options.state === "open" ? null : options.state);

  const pay = async () => {
    if (!now || (scope === "question" && !question.trim())) return;
    setBusy(true);
    setFailed(null);
    const res = await postJson<{ url?: string; error?: string }>("/api/ziwei/checkout", { scope, question: scope === "question" ? question : "", timing: { decade: now.decade, year: now.year } });
    if (res.ok && res.data.url) return window.location.assign(res.data.url);
    setBusy(false);
    const code = res.data.error;
    if (code === "support" || code === "paused" || code === "limit") return setRefused(code);
    setFailed(t(code === "email_not_verified" ? "app.ask.verify_email" : code === "no_chart" ? "app.chart.ask_no_chart" : "app.chart.ask_failed"));
  };

  return (
    <div data-page className="flex max-w-[560px] flex-col gap-5">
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
            <div role="radiogroup" aria-label={t("app.chart.ask_what")} className="glass grid grid-cols-3 gap-0.5 rounded-full p-[3px]">
              {(["decade", "year", "question"] as const).map((s) => (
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
          <div className="flex items-start gap-3 rounded-2xl border border-nebula bg-ink px-4 py-3">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 flex-none text-accent"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" /><path d="M9 12l2 2 4-4" /></svg>
            <p className="m-0 text-[13px] leading-relaxed text-haze">{t("app.chart.ask_ai_note")}</p>
          </div>
          {state ? (
            <AskState state={state} limit={options.limit} resetsAt={options.resetsAt} onEdit={() => (setRefused(null), setQuestion(""))} />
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
