import { formatDate } from "@astro/copy/dates";
import { palaceText, ziweiLibrary } from "@astro/meanings/ziwei";
import { findPatterns, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import { useMemo, useState } from "react";
import { localTimeZone, postJson } from "@/lib/client";
import { ApiError } from "../api";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";
import { Whole } from "../Whole";
import { PageHead } from "../shell/PageHead";
import { BirthForm } from "../ziwei/BirthForm";
import { ChartGrid } from "../ziwei/ChartGrid";
import { chartFor, localToday, monthNow } from "../ziwei/compute";
import { DailyInsight } from "../ziwei/DailyInsight";
import { FullReading } from "../ziwei/FullReading";
import { KeptCharts } from "../ziwei/KeptCharts";
import { MonthReading } from "../ziwei/MonthReading";

// Zi Wei Dou Shu, Part B (spec 2026-12-09 §5.1–5.2, boards Z1–Z4). This screen's chunk carries the engine; charts are
// worked out here. Guests get this month's reading without anything leaving the device; accounts save the chart.

interface Me {
  profile: { birth: StoredBirth; chart: ZiweiChart } | null;
  /** Set once, when a chart saved under older rules was just brought up to date and a star moved or a mark changed. */
  chartUpdated?: { moved: string[]; brightness: string[] } | null;
  /** The account name's first word, for the detailed chart's centre (only on this, the person's own chart). */
  firstName?: string | null;
  nextChangeAt: string | null;
}

/** This month's timing for a chart, or null if the engine can't read it (it shouldn't happen; the chart still shows). */
function useMonth(chart: ZiweiChart | null, timeZone: string) {
  return useMemo(() => {
    if (!chart) return null;
    try {
      return monthNow(chart, localToday(timeZone));
    } catch {
      return null;
    }
  }, [chart, timeZone]);
}

function Header({ title, intro }: { title: string; intro: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <PageHead title={title} />
      <p className="m-0 page-narrow leading-relaxed text-haze">{intro}</p>
    </div>
  );
}

const Footer = () => <p className="m-0 text-xs leading-relaxed text-muted">{useSession().t("app.chart.footer")}</p>;

/** Guests see the full reading's summary and the three palaces of the life triangle (命 官 财); an account shows all twelve. */
const GUEST_PALACES = ["life", "career", "wealth"] as const;

function GuestChart() {
  const { t } = useSession();
  const [chart, setChart] = useState<ZiweiChart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const month = useMonth(chart, localTimeZone());
  const show = (b: StoredBirth) => {
    const built = chartFor(b);
    setError(built ? null : t("app.chart.error_date"));
    setChart(built?.chart ?? null);
  };
  if (!chart || !month) {
    return (
      <div data-page className="flex page-narrow flex-col gap-6">
        <Header title={t("app.chart.form_title")} intro={t("app.chart.guest_intro")} />
        <BirthForm submitLabel={t("app.chart.guest_build")} note={t("app.chart.guest_privacy")} error={error} onSubmit={show} />
      </div>
    );
  }
  return (
    <div data-page className="flex page-narrow flex-col gap-6">
      <MonthReading chart={chart} month={month} />
      <p className="m-0 flex items-start gap-2 text-[12.5px] leading-relaxed text-haze">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="mt-0.5 flex-none text-accent"><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M10 18h4" /></svg>
        {t("app.chart.guest_privacy")}
      </p>
      <FullReading chart={chart} lib={ziweiLibrary(t.locale === "zh" ? "zh" : "en")} lang={t.locale === "zh" ? "zh" : "en"} patterns={findPatterns(chart)} only={GUEST_PALACES} />
      <section className="flex flex-col gap-2.5 rounded-[18px] border border-nebula bg-ink p-4">
        <h2 className="m-0 text-[17px] font-semibold">{t("app.chart.signup_title")}</h2>
        <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t("app.chart.signup_body")}</p>
        <a href="/sign-up" className="btn-primary min-h-12">{t("app.chart.signup")}</a>
      </section>
      <button type="button" onClick={() => setChart(null)} className="btn-ghost self-start">{t("app.chart.again")}</button>
      <Footer />
    </div>
  );
}

interface ReadingRow {
  id: string;
  status: string;
  scope: "decade" | "year" | "question" | "chart" | "pair";
  question: string;
  localDay: string;
}

interface AskPrices {
  state: string;
  prices: Record<string, number | null>;
  reader: { state: string; prices: Record<string, number | null> };
}

/** R3 "Go deeper": the paid whole-chart reading, shown only once it's on sale by AI or by a Zi Wei reader. */
function GoDeeper({ ask }: { ask: AskPrices | null }) {
  const { t } = useSession();
  const open = (s: string) => s === "open" || s === "limit";
  if (!ask || !((open(ask.state) && ask.prices.chart != null) || (open(ask.reader.state) && ask.reader.prices.chart != null))) return null;
  return (
    <section aria-labelledby="zw-deeper" className="flex flex-col gap-2.5 rounded-[16px] border border-accent/35 bg-ink p-4">
      <h3 id="zw-deeper" className="m-0 text-[16px] font-semibold">{t("app.chart.full_deeper_title")}</h3>
      <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t("app.chart.full_deeper_body")}</p>
      <a href="/chart/ask?scope=chart" className="btn-primary min-h-11 self-start px-5">{t("app.chart.full_deeper")}</a>
    </section>
  );
}

/** Paid Zi Wei readings (Part C2): "Get a reading", and the person's readings so far. */
function ZiweiReadings({ ask }: { ask: AskPrices | null }) {
  const { t } = useSession();
  const { data } = useData<{ readings: ReadingRow[] }>("/api/ziwei/readings");
  // Shown once readings are on sale (or the person has some); the button waits for the sale.
  const selling = ask?.state === "open" || ask?.state === "limit";
  if (!selling && !data?.readings.length) return null;
  const status = (s: string) =>
    t(s === "ready" || s === "follow_up" || s === "answered" ? "app.chart.status_ready" : s === "writing" ? "app.chart.status_writing" : s === "refunding" || s === "refunded" ? "app.chart.status_refunded" : "app.chart.status_reader");
  return (
    <section aria-labelledby="zw-readings" className="flex page-narrow flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="zw-readings" className="m-0 text-[19px] font-semibold">{t("app.chart.readings_title")}</h2>
        {selling ? <a href="/chart/ask" className="btn-primary min-h-11 px-5">{t("app.chart.get_reading")}</a> : null}
      </div>
      {data?.readings.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {data.readings.map((r) => (
            <li key={r.id}>
              <a href={`/chart/reading/${r.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-nebula bg-ink px-4 py-2.5 text-moon no-underline">
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px]">{t(`app.chart.ask_name_${r.scope}`)}</span>
                  <span className="truncate text-xs text-haze">{formatDate(r.localDay, "UTC", t.locale)}{r.question ? ` · ${r.question}` : ""}</span>
                </span>
                <span className="flex-none text-xs text-haze">{status(r.status)}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function AccountChart() {
  const { t, user } = useSession();
  const { data, error: loadError } = useData<Me>("/api/ziwei/me");
  const { data: ask } = useData<AskPrices>("/api/ziwei/ask");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [noteSeen, setNoteSeen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const tz = user?.timeZone ?? localTimeZone();
  const chart = data?.profile?.chart ?? null;
  const month = useMonth(chart, tz);
  if (loadError) return <Failed error={loadError} />;
  if (!data) return <Loading />;
  const limit = (iso: string | null) => (iso ? t("app.chart.limit", { date: formatDate(iso, tz, t.locale) }) : null);

  const save = async (b: StoredBirth) => {
    const built = chartFor(b);
    if (!built) return setError(t("app.chart.error_date"));
    setBusy(true);
    setError(null);
    const res = await postJson<{ nextChangeAt?: string | null }>("/api/ziwei/me", { birth: b, chart: built.chart }, {}, "PUT");
    setBusy(false);
    if (res.status === 409) return setError(limit(res.data.nextChangeAt ?? null));
    if (!res.ok) return setError(t("app.chart.error_save"));
    setEditing(false);
    refreshData();
  };

  const remove = async () => {
    setBusy(true);
    const res = await postJson("/api/ziwei/me", {}, {}, "DELETE");
    setBusy(false);
    setDeleting(false);
    if (!res.ok) return setError(t("app.chart.error_save"));
    refreshData();
  };

  if (!data.profile || editing) {
    const blocked = data.profile ? data.nextChangeAt : null;
    return (
      <div data-page className="flex page-narrow flex-col gap-6">
        <Header title={t("app.chart.form_title")} intro={data.profile ? t("app.chart.limit_rule") : t("app.chart.form_intro")} />
        {blocked ? (
          <>
            <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{limit(blocked)}</p>
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost self-start">{t("app.chart.cancel")}</button>
          </>
        ) : (
          <BirthForm initial={data.profile?.birth} submitLabel={t(data.profile ? "app.chart.save_changes" : "app.chart.build")} note={t("app.chart.privacy")} busy={busy} error={error} onSubmit={(b) => void save(b)} onCancel={data.profile ? () => setEditing(false) : undefined} />
        )}
      </div>
    );
  }

  const palace = month && data.profile.chart.palaces.find((p) => p.branch === month.timing.month.branch)?.palace;
  const lead = month && palace ? { label: t("app.chart.month_title", { palace: palaceText(ziweiLibrary(t.locale === "zh" ? "zh" : "en"), palace).name }), body: <MonthReading chart={data.profile.chart} month={month} save folded /> } : undefined;
  return (
    <Whole>
    <div data-page className="flex flex-col gap-6">
      {data.chartUpdated && !noteSeen ? (
        <div role="status" className="page-narrow flex flex-col gap-3 rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="m-0 leading-relaxed">{t(data.chartUpdated.moved.length ? "app.chart.updated_moved" : "app.chart.updated_marks")}</p>
          <button type="button" className="btn-ghost shrink-0" onClick={() => setNoteSeen(true)}>{t("app.chart.updated_ok")}</button>
        </div>
      ) : null}
      <ChartGrid chart={data.profile.chart} now={month?.timing ?? null} owner={{ firstName: data.firstName ?? null, sunTime: data.profile.birth.time.kind === "clock" }} deeper={<GoDeeper ask={ask} />} title={t("app.chart.title")} lead={lead} />
      <a href="/chart/year" className="page-narrow line-row w-full border-y border-[rgb(206_222_255/0.14)] py-4">
        <span className="flex flex-1 flex-col gap-1">
          <span className="line-name">{t("app.chart.year_open")}</span>
          <span className="text-[15px] leading-relaxed text-haze">{t("app.chart.year_open_body")}</span>
        </span>
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="flex-none text-accent"><path d="m9 6 6 6-6 6" /></svg>
      </a>
      {month ? <DailyInsight chart={data.profile.chart} today={localToday(tz)} now={month.timing} /> : null}
      <ZiweiReadings ask={ask} />
      <KeptCharts />
      <Footer />
      <div className="flex page-narrow flex-col gap-3 border-t border-nebula pt-5">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setError(null); setEditing(true); }} className="btn-ghost">{t("app.chart.edit")}</button>
          {deleting ? null : <button type="button" onClick={() => setDeleting(true)} className="btn-ghost border-error/60 text-error">{t("app.chart.delete")}</button>}
        </div>
        {deleting ? (
          <div role="alertdialog" aria-labelledby="zw-del" className="flex flex-col gap-3 rounded-2xl border border-error/40 bg-ink p-4">
            <p id="zw-del" className="m-0 text-sm leading-relaxed">{t("app.chart.delete_confirm")}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void remove()} className="btn-primary flex-1 bg-error">{t("app.chart.delete_yes")}</button>
              <button type="button" onClick={() => setDeleting(false)} className="btn-ghost flex-1">{t("app.chart.cancel")}</button>
            </div>
          </div>
        ) : null}
        {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
      </div>
    </div>
    </Whole>
  );
}

export default function ChartPage() {
  const { t, user, features } = useSession();
  useTitle(t("app.chart.meta"));
  if (!features?.ziwei) return <Failed error={new ApiError(404, "not_found")} />;
  return user ? <AccountChart /> : <GuestChart />;
}
