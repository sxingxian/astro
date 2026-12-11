import type { StoredBirth } from "@astro/ziwei";
import { useEffect, useMemo, useState } from "react";
import { localTimeZone } from "@/lib/client";
import { Loading } from "../data";
import { useSession, useTitle } from "../session";
import { BackToChat, Remember, TgFrame, TgGate, TgHeader } from "../tg/Frame";
import { useTgSession } from "../tg/session";
import { secureStorage } from "../tg/telegram";
import { BirthForm } from "../ziwei/BirthForm";
import { ChartGrid } from "../ziwei/ChartGrid";
import { chartFor, localToday, monthNow } from "../ziwei/compute";
import { MonthReading } from "../ziwei/MonthReading";

// Zi Wei Dou Shu inside Telegram (a Metadosi bot's Mini App). The chart and this month's reading are worked out here,
// on the phone, from Astro's published text, exactly as for a guest. The server is asked only who this is. Birth
// details are remembered only in Telegram's secure storage on the phone, and only when the person ticks Remember.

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

function Chart() {
  const { t } = useSession();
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
  const state = useTgSession("ziwei");
  return <TgFrame>{features?.ziwei ? <TgGate state={state}>{() => <Chart />}</TgGate> : <TgGate state={{ status: "off" }}>{() => null}</TgGate>}</TgFrame>;
}
