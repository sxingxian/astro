import type { DeskRequest } from "@astro/app-core/paid/reader/desk";
import { formatDate } from "@astro/copy/dates";
import { cityById, formatMinutes } from "@astro/ziwei";
import { useState } from "react";
import { useSession } from "../session";
import { ChartGrid } from "./ChartGrid";
import { chartFor, hourName, hourRange, solarOf } from "./compute";

type Z = NonNullable<DeskRequest["ziwei"]>;

/**
 * Z7, a Zi Wei request on the Desk (Part D2): the chart and timing it was asked with, and the birth details for the
 * reader's own checks while they hold it. Loaded only for Zi Wei requests (it brings the engine, for the sun time).
 */
export default function DeskZiwei({ z }: { z: Z }) {
  const { t } = useSession();
  return (
    <section aria-labelledby="zw-chart-h" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="zw-chart-h" className="m-0 text-base font-semibold">{t("app.ziwei_reader.desk_chart")}</h2>
        <p className="m-0 text-xs text-muted">{t("app.ziwei_reader.desk_as_of", { date: formatDate(z.asOf, "UTC", t.locale) })}</p>
      </div>
      <ChartGrid chart={z.chart} now={z.timing} />
      <Birth z={z} />
    </section>
  );
}

function Birth({ z }: { z: Z }) {
  const { t } = useSession();
  const [copied, setCopied] = useState(false);
  if (!z.birth) return <p className="m-0 rounded-2xl border border-dashed border-accent/30 p-4 text-sm text-haze">{t("app.ziwei_reader.desk_birth_later")}</p>;
  const b = z.birth;
  const city = cityById(b.city);
  const solar = solarOf(b.date);
  const sun = b.time.kind === "clock" ? (chartFor(b)?.sun ?? null) : null;
  const l = z.chart.lunar;
  // The chart's own lunar date, shown beside the birth date only when the chart was cast for that same day.
  const lunar = solar && z.chart.solarDate === solar ? ` (农历${l.leap ? "闰" : ""}${l.month}月${l.day}日)` : "";
  const date = b.date.calendar === "lunar" ? `农历 ${b.date.year}年${b.date.leap ? "闰" : ""}${b.date.month}月${b.date.day}日${solar ? ` · ${formatDate(solar, "UTC", t.locale)}` : ""}` : `${formatDate(b.date.date, "UTC", t.locale)}${lunar}`;
  const period = (h: number) => `${hourName(h)} (${hourRange(h)})`;
  const time = b.time.kind === "clock" ? formatMinutes(b.time.minutes) : t("app.ziwei_reader.desk_period", { hour: period(b.time.hour) });
  const rows: [string, string][] = [
    [t("app.ziwei_reader.desk_row_date"), date],
    [t("app.ziwei_reader.desk_row_time"), time],
    [t("app.ziwei_reader.desk_row_place"), city ? `${city.name}, ${city.country}` : "—"],
    ...(sun ? ([[t("app.ziwei_reader.desk_row_sun"), `${formatMinutes(sun.minutes)} · ${period(sun.hour)}${solar && sun.date !== solar ? ` · ${formatDate(sun.date, "UTC", t.locale)}` : ""}`]] as [string, string][]) : []),
    [t("app.chart.calc_label"), t(b.calcAs === "male" ? "app.chart.calc_male" : "app.chart.calc_female")]
  ];
  async function copy() {
    try {
      await navigator.clipboard.writeText(rows.map(([k, v]) => `${k}: ${v}`).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <section aria-labelledby="zw-birth-h" className="panel flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 id="zw-birth-h" className="m-0 text-sm font-semibold">{t("app.ziwei_reader.desk_birth_title")}</h3>
        <button type="button" className="btn-ghost min-h-9 px-3 text-sm" onClick={() => void copy()}>
          <span aria-live="polite">{copied ? t("app.ziwei_reader.desk_copied") : t("app.ziwei_reader.desk_copy")}</span>
        </button>
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="m-0 text-moon">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.ziwei_reader.desk_birth_note")}</p>
    </section>
  );
}
