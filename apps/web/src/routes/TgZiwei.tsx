import { palaceText, ziweiLibrary, zwNames } from "@astro/meanings/ziwei";
import { BRANCHES, type Palace, type StoredBirth, type ZiweiChart } from "@astro/ziwei";
import type { Timing } from "@astro/ziwei/engine";
import { useEffect, useMemo, useState } from "react";
import { localTimeZone } from "@/lib/client";
import { Loading } from "../data";
import { useSession, useTitle } from "../session";
import { BackToChat, Remember, stars, TgFrame, TgGate, TgHeader } from "../tg/Frame";
import { buyPass, orderZiwei, tgPost, useTgSession, type OrderOutcome, type TgPass, type TgReadings, type TgState, type ZiweiScope } from "../tg/session";
import { secureStorage } from "../tg/telegram";
import { BirthForm } from "../ziwei/BirthForm";
import { ChartGrid } from "../ziwei/ChartGrid";
import { chartFor, localToday, monthNow } from "../ziwei/compute";
import { DailyInsight } from "../ziwei/DailyInsight";
import { MonthReading } from "../ziwei/MonthReading";
import { AskState } from "./Ask";

// Zi Wei Dou Shu inside Telegram (a Metadosi bot's Mini App). The chart and this month's reading are worked out here,
// on the phone, from Astro's published text, exactly as for a guest. The server is asked only who this is. Birth
// details are remembered only in Telegram's secure storage on the phone, and only when the person ticks Remember.
// With a Daily pass (bought for Stars in the bot), the daily insight's lines come from the server; the chart never does.

const KEY = "astro_ziwei_birth";

/** Stored details, or null when there are none or they don't build a chart (an older or damaged value). */
function readBirth(raw: string | null): StoredBirth | null {
  if (!raw || raw.length > 2000) return null;
  try {
    const b = JSON.parse(raw) as StoredBirth;
    return chartFor(b) ? b : null;
  } catch {
    return null;
  }
}

/**
 * A Zi Wei AI reading for Stars: this ten-year period, this year or a question. Only the finished chart and today's
 * timing are sent; the reading is written and checked at Astro and arrives in the chat.
 */
function AskAi({ token, chart, timing, readings, onExpired }: { token: string; chart: ZiweiChart; timing: Timing; readings: TgReadings; onExpired: () => void }) {
  const { t } = useSession();
  const scopes = (["decade", "year", "question"] as const).filter((s) => readings[s] !== null);
  const [scope, setScope] = useState<ZiweiScope>(scopes[0] ?? "decade");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<OrderOutcome | null>(null);
  if (!scopes.length) return null;
  const price = readings[scope];
  const lib = ziweiLibrary(t.locale === "zh" ? "zh" : "en");
  const palaceOf = (b: (typeof BRANCHES)[number]) => palaceText(lib, chart.palaces[BRANCHES.indexOf(b)]!.palace).name;
  const note =
    scope === "decade"
      ? t("app.chart.scope_decade_note", { from: String(timing.decade.range[0]), to: String(timing.decade.range[1]), palace: palaceOf(timing.decade.branch) })
      : scope === "year"
        ? t("app.chart.scope_year_note", { year: zwNames(lib, t.locale === "zh" ? "zh" : "en").stemBranch(timing.year.stem, timing.year.yearBranch), palace: palaceOf(timing.year.branch) })
        : t("app.chart.scope_question_note");
  const pay = async () => {
    if (busy || price === null || (scope === "question" && !question.trim())) return;
    setBusy(true);
    setOutcome(null);
    const r = await orderZiwei(token, { scope, question, chart, timing: { decade: timing.decade, year: timing.year }, locale: t.locale === "zh" ? "zh" : "en" });
    setBusy(false);
    if (r === "expired") return onExpired();
    setOutcome(r === "cancelled" ? null : r);
  };
  if (outcome === "sent") {
    return (
      <section className="flex flex-col gap-3 rounded-2xl border border-nebula bg-ink p-4">
        <h2 className="m-0 font-display text-2xl font-medium">{t("app.tg.ask_title")}</h2>
        <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm leading-relaxed text-moon">{t("app.tg.ask_sent")}</p>
        <BackToChat />
      </section>
    );
  }
  return (
    <section aria-labelledby="tg-ask" className="flex flex-col gap-4 rounded-2xl border border-nebula bg-ink p-4">
      <div className="flex flex-col gap-1">
        <h2 id="tg-ask" className="m-0 font-display text-2xl font-medium">{t("app.tg.ask_title")}</h2>
        <p className="m-0 text-sm leading-relaxed text-haze">{t("app.tg.ask_intro")}</p>
      </div>
      {scopes.length > 1 ? (
        <div role="radiogroup" aria-label={t("app.chart.ask_what")} className={`glass grid gap-0.5 rounded-full p-[3px] ${scopes.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {scopes.map((s) => (
            <button key={s} type="button" role="radio" aria-checked={s === scope} onClick={() => (setScope(s), setOutcome(null))} className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${s === scope ? "glass-lens" : "bg-transparent"}`}>
              {t(`app.chart.scope_${s}`)}
            </button>
          ))}
        </div>
      ) : null}
      <p className="m-0 text-[13px] leading-relaxed text-haze">{note}</p>
      {scope === "question" ? (
        <div className="field">
          <label htmlFor="tg-zw-q">{t("app.chart.ask_question")}</label>
          <textarea id="tg-zw-q" className="input min-h-[84px] resize-none py-2.5" rows={3} maxLength={280} value={question} onChange={(e) => (setQuestion(e.target.value), setOutcome(null))} />
        </div>
      ) : null}
      <p className="m-0 text-[12.5px] leading-relaxed text-haze">{t("app.tg.ask_note")}</p>
      {outcome === "support" ? (
        <AskState state="support" limit={0} resetsAt="" onEdit={() => (setOutcome(null), setQuestion(""))} />
      ) : (
        <div className="flex flex-col gap-2.5">
          {price !== null ? (
            <div className="flex justify-between text-sm text-haze">
              <span>{t(`app.chart.ask_name_${scope}`)}</span>
              <span className="text-moon">{stars(price)}</span>
            </div>
          ) : null}
          {outcome ? <p role="alert" className="m-0 text-sm text-error">{t(outcome === "limit" ? "app.tg.ask_limit" : outcome === "paused" ? "app.tg.ask_paused" : "app.tg.ask_failed")}</p> : null}
          <button type="button" disabled={busy || price === null || (scope === "question" && !question.trim())} onClick={() => void pay()} className="btn-primary min-h-12">
            {t("app.chart.pass_buy")}
          </button>
        </div>
      )}
    </section>
  );
}

function Chart({ token, pass, readings, refresh }: { token: string; pass: TgPass; readings: TgReadings; refresh: () => Promise<TgState> }) {
  const { t } = useSession();
  const [lines, setLines] = useState<Record<Palace, string> | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!pass.active) return;
    let live = true;
    void tgPost<{ lines: Record<Palace, string> }>("/api/tg/ziwei/day", token, { timeZone: localTimeZone(), locale: t.locale === "zh" ? "zh" : "en" }).then((r) => {
      if (live && r.ok) setLines(r.data.lines);
    });
    return () => {
      live = false;
    };
  }, [token, pass.active, t.locale]);
  const buy = async (days: 14 | 30) => {
    setWaiting(false);
    const r = await buyPass("ziwei", token, days, refresh);
    if (r === "expired") setExpired(true);
    if (r === "waiting") setWaiting(true);
    return r === "failed" || r === "paused" ? t("app.chart.pass_paused") : null;
  };
  // undefined: still reading the phone's storage.
  const [birth, setBirth] = useState<StoredBirth | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const canKeep = secureStorage.available();
  useEffect(() => {
    void secureStorage.get(KEY).then((raw) => setBirth(readBirth(raw)));
  }, []);
  const built = useMemo(() => (birth ? chartFor(birth) : null), [birth]);
  const month = useMemo(() => {
    if (!built) return null;
    try {
      return monthNow(built.chart, localToday(localTimeZone()));
    } catch {
      return null;
    }
  }, [built]);

  if (birth === undefined) return <Loading />;
  if (expired) {
    return (
      <>
        <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm leading-relaxed text-moon">{t("app.tg.expired")}</p>
        <BackToChat />
      </>
    );
  }

  const show = (b: StoredBirth) => {
    if (!chartFor(b)) return setError(t("app.chart.error_date"));
    setError(null);
    setNote(null);
    setBirth(b);
    setEditing(false);
    void secureStorage.set(KEY, remember && canKeep ? JSON.stringify(b) : null);
  };
  const forget = () => {
    void secureStorage.set(KEY, null);
    setBirth(null);
    setNote(t("app.tg.forgotten"));
  };

  if (!birth || !built || !month || editing) {
    return (
      <>
        <TgHeader eyebrow={t("app.chart.eyebrow")} title={t("app.chart.form_title")} intro={t("app.chart.guest_intro")} />
        {note ? <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{note}</p> : null}
        <BirthForm
          initial={birth ?? undefined}
          submitLabel={t("app.chart.build")}
          note={t("app.tg.ziwei_privacy")}
          extra={<Remember on={remember} onChange={setRemember} available={canKeep} />}
          error={error}
          onSubmit={show}
          onCancel={birth ? () => setEditing(false) : undefined}
        />
        <BackToChat />
      </>
    );
  }

  return (
    <>
      <TgHeader eyebrow={t("app.chart.eyebrow")} title={t("app.chart.title")} />
      <ChartGrid chart={built.chart} now={month.timing} owner={{ firstName: null, sunTime: built.sun !== null }} />
      <MonthReading chart={built.chart} month={month} />
      <DailyInsight
        chart={built.chart}
        today={localToday(localTimeZone())}
        now={month.timing}
        tg={{ active: pass.active, prices: pass.prices, lines, priceText: stars, buy, waiting }}
      />
      <AskAi token={token} chart={built.chart} timing={month.timing} readings={readings} onExpired={() => setExpired(true)} />
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.chart.footer")}</p>
      <p className="m-0 text-[12.5px] leading-relaxed text-haze">{t("app.tg.ziwei_privacy")}</p>
      <div className="flex flex-wrap gap-2 border-t border-nebula pt-5">
        <button type="button" onClick={() => setEditing(true)} className="btn-ghost">{t("app.tg.change")}</button>
        <button type="button" onClick={forget} className="btn-ghost">{t("app.tg.forget")}</button>
        <BackToChat />
      </div>
    </>
  );
}

export default function TgZiwei() {
  const { t, features } = useSession();
  useTitle(t("app.chart.meta"));
  const { state, refresh } = useTgSession("ziwei");
  return <TgFrame>{features?.ziwei ? <TgGate state={state}>{(token, pass, readings) => <Chart token={token} pass={pass} readings={readings} refresh={refresh} />}</TgGate> : <TgGate state={{ status: "off" }}>{() => null}</TgGate>}</TgFrame>;
}
