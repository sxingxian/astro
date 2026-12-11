import type { Palace, StoredBirth } from "@astro/ziwei";
import { useEffect, useMemo, useState } from "react";
import { localTimeZone } from "@/lib/client";
import { Loading } from "../data";
import { useSession, useTitle } from "../session";
import { BackToChat, Remember, stars, TgFrame, TgGate, TgHeader } from "../tg/Frame";
import { buyPass, tgPost, useTgSession, type TgPass, type TgState } from "../tg/session";
import { secureStorage } from "../tg/telegram";
import { BirthForm } from "../ziwei/BirthForm";
import { ChartGrid } from "../ziwei/ChartGrid";
import { chartFor, localToday, monthNow } from "../ziwei/compute";
import { DailyInsight } from "../ziwei/DailyInsight";
import { MonthReading } from "../ziwei/MonthReading";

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

function Chart({ token, pass, refresh }: { token: string; pass: TgPass; refresh: () => Promise<TgState> }) {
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
      <ChartGrid chart={built.chart} now={month.timing} />
      <MonthReading chart={built.chart} month={month} />
      <DailyInsight
        chart={built.chart}
        today={localToday(localTimeZone())}
        now={month.timing}
        tg={{ active: pass.active, prices: pass.prices, lines, priceText: stars, buy, waiting }}
      />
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
  return <TgFrame>{features?.ziwei ? <TgGate state={state}>{(token, pass) => <Chart token={token} pass={pass} refresh={refresh} />}</TgGate> : <TgGate state={{ status: "off" }}>{() => null}</TgGate>}</TgFrame>;
}
