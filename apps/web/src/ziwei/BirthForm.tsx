import { cityById, formatMinutes, searchCities, sunTime, type City, type StoredBirth } from "@astro/ziwei";
import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { DatePicker } from "@/components/DatePicker";
import { TimePicker } from "@/components/TimePicker";
import { useSession } from "../session";
import { hourName, hourRange, solarOf } from "./compute";

type Calendar = "solar" | "lunar";
type TimeKind = "clock" | "period";

const pad = (n: number) => String(n).padStart(2, "0");
const minutesOf = (hhmm: string) => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** Two-option or more segmented control (radios), as on Ask's guidance choice. */
function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V | null; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="glass grid gap-0.5 rounded-full p-[3px]" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`min-h-10 rounded-full border-0 text-sm font-medium text-moon ${v === value ? "glass-lens" : "bg-transparent"}`}>
          {text}
        </button>
      ))}
    </div>
  );
}

const help = "m-0 text-[13px] leading-relaxed text-haze";

/** Country names in the page's language, so "Malaysia" or "马来西亚" finds that country's cities. */
function useCountryNames(locale: "en" | "zh") {
  return useMemo(() => {
    const out: Record<string, string> = {};
    try {
      const names = new Intl.DisplayNames([locale === "zh" ? "zh-Hans" : "en"], { type: "region" });
      for (const code of ["SG", "MY", "CN", "TW", "HK", "MO", "ID", "TH", "PH", "VN", "AU", "NZ", "GB", "US", "CA", "IN", "JP", "KR"]) out[code] = names.of(code) ?? code;
    } catch {
      // Older browsers: search by city name only.
    }
    return out;
  }, [locale]);
}

function CityPicker({ value, onChange }: { value: City | null; onChange: (c: City | null) => void }) {
  const { t } = useSession();
  const id = useId();
  const [query, setQuery] = useState("");
  const countries = useCountryNames(t.locale === "zh" ? "zh" : "en");
  const found = useMemo(() => searchCities(query, countries, 6), [query, countries]);
  if (value) {
    return (
      <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-nebula bg-ink px-3">
        <span className="text-[15px]">{value.name}{countries[value.country] ? `, ${countries[value.country]}` : ""}</span>
        <button type="button" onClick={() => onChange(null)} className="min-h-10 border-0 bg-transparent px-2 text-sm text-accent">{t("app.chart.city_change")}</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <input id={`${id}-q`} className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("app.chart.city_placeholder")} autoComplete="off" aria-label={t("app.chart.city_label")} aria-controls={`${id}-list`} />
      {query.trim() ? (
        found.length ? (
          <ul id={`${id}-list`} className="m-0 flex list-none flex-col overflow-hidden rounded-xl border border-nebula bg-ink p-0">
            {found.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onChange(c)} className="flex min-h-11 w-full items-center border-0 border-b border-nebula bg-transparent px-3 text-left text-[15px] text-moon last:border-b-0">
                  {c.name}
                  <span className="ml-1.5 text-sm text-muted">{countries[c.country] ?? c.country}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={help}>{t("app.chart.city_none")}</p>
        )
      ) : null}
    </div>
  );
}

/**
 * Z1: date (solar or lunar), time (exact or a two-hour period, or "I don't know"), city and Calculate as. Works the
 * sun-time line out as the person types; hands back `StoredBirth` and never sends anything itself.
 */
export function BirthForm({ initial, submitLabel, note, extra, busy, error, onSubmit, onCancel }: { initial?: StoredBirth | null; submitLabel: string; note: ReactNode; extra?: ReactNode; busy?: boolean; error?: string | null; onSubmit: (b: StoredBirth) => void; onCancel?: () => void }) {
  const { t } = useSession();
  const id = useId();
  const today = new Date().toISOString().slice(0, 10);
  const d = initial?.date;
  const [calendar, setCalendar] = useState<Calendar>(d?.calendar ?? "solar");
  const [solar, setSolar] = useState(d?.calendar === "solar" ? d.date : "");
  const [ly, setLy] = useState(d?.calendar === "lunar" ? String(d.year) : "");
  const [lm, setLm] = useState(d?.calendar === "lunar" ? d.month : 1);
  const [ld, setLd] = useState(d?.calendar === "lunar" ? d.day : 1);
  const [leap, setLeap] = useState(d?.calendar === "lunar" ? d.leap : false);
  const [unknown, setUnknown] = useState(false);
  const [kind, setKind] = useState<TimeKind>(initial?.time.kind ?? "clock");
  const [clock, setClock] = useState(initial?.time.kind === "clock" ? `${pad(Math.floor(initial.time.minutes / 60))}:${pad(initial.time.minutes % 60)}` : "");
  const [period, setPeriod] = useState(initial?.time.kind === "period" ? initial.time.hour : 7);
  const [city, setCity] = useState<City | null>(initial ? (cityById(initial.city) ?? null) : null);
  const [calcAs, setCalcAs] = useState<StoredBirth["calcAs"] | null>(initial?.calcAs ?? null);
  const [missing, setMissing] = useState(false);

  const date: StoredBirth["date"] | null =
    calendar === "solar" ? (/^\d{4}-\d{2}-\d{2}$/.test(solar) ? { calendar, date: solar } : null) : /^\d{4}$/.test(ly) ? { calendar, year: Number(ly), month: lm, day: ld, leap } : null;
  const solarDate = date ? solarOf(date) : null;
  const minutes = minutesOf(clock);
  const sun = kind === "clock" && solarDate && minutes !== null && city ? sunTime(solarDate, minutes, city.timeZone, city.longitude) : null;
  const badDate = date !== null && (solarDate === null || solarDate > today || solarDate < "1900-01-31");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!date || badDate || !city || !calcAs || (kind === "clock" && minutes === null)) return setMissing(true);
    onSubmit({ date, time: kind === "clock" ? { kind, minutes: minutes! } : { kind, hour: period }, city: city.id, calcAs });
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="field">
        <span className="text-sm font-semibold text-haze">{t("app.chart.date_label")}</span>
        <Segmented label={t("app.chart.calendar_label")} value={calendar} options={[["solar", t("app.chart.solar")], ["lunar", t("app.chart.lunar")]]} onChange={setCalendar} />
        {calendar === "solar" ? (
          <DatePicker id={`${id}-date`} label={t("app.chart.date_label")} hideLabel value={solar} onChange={setSolar} min="1900-01-31" max={today} />
        ) : (
          <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-2">
            <input inputMode="numeric" className="input" maxLength={4} placeholder="1992" value={ly} onChange={(e) => setLy(e.target.value.replace(/\D/g, ""))} aria-label={t("app.chart.lunar_year")} />
            <select className="input" value={lm} onChange={(e) => setLm(Number(e.target.value))} aria-label={t("app.chart.lunar_month")}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <select className="input" value={ld} onChange={(e) => setLd(Number(e.target.value))} aria-label={t("app.chart.lunar_day")}>
              {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <label className="col-span-3 flex min-h-10 items-center gap-2 text-sm text-haze">
              <input type="checkbox" checked={leap} onChange={(e) => setLeap(e.target.checked)} className="size-5 accent-accent" />
              {t("app.chart.leap")}
            </label>
          </div>
        )}
        {badDate ? <p role="alert" className="m-0 text-sm text-error">{t("app.chart.error_date")}</p> : null}
      </div>

      <div className="field">
        <span className="text-sm font-semibold text-haze">{t("app.chart.time_label")}</span>
        {unknown ? (
          <div className="flex flex-col gap-1.5 rounded-2xl border border-nebula bg-ink px-4 py-3">
            <span className="text-[15px] font-semibold">{t("app.chart.unknown_title")}</span>
            <p className={help}>{t("app.chart.unknown_body")}</p>
            <a href="/today" className="self-start text-sm">{t("app.tabs.today")}</a>
          </div>
        ) : (
          <>
            <Segmented label={t("app.chart.time_label")} value={kind} options={[["clock", t("app.chart.time_exact")], ["period", t("app.chart.time_period")]]} onChange={setKind} />
            {kind === "clock" ? (
              <>
                <TimePicker id={`${id}-time`} label={t("app.chart.time_exact")} hideLabel value={clock} onChange={setClock} />
                {sun && city ? (
                  <p className={help} aria-live="polite">
                    {t("app.chart.sun_line", { city: city.name, time: formatMinutes(sun.minutes), hour: `${hourName(sun.hour)} (${hourRange(sun.hour)})` })}
                    {sun.nearEdge ? ` ${t("app.chart.sun_edge")}` : ""}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <select className="input" value={period} onChange={(e) => setPeriod(Number(e.target.value))} aria-label={t("app.chart.time_period")}>
                  {Array.from({ length: 13 }, (_, h) => <option key={h} value={h}>{`${hourName(h)} · ${hourRange(h)}`}</option>)}
                </select>
                <p className={help}>{t("app.chart.period_help")}</p>
              </>
            )}
          </>
        )}
        <button type="button" onClick={() => setUnknown(!unknown)} className="min-h-10 self-start border-0 bg-transparent p-0 text-sm text-accent">
          {t(unknown ? "app.chart.known_toggle" : "app.chart.unknown_toggle")}
        </button>
      </div>

      {unknown ? null : (
        <>
          <div className="field">
            <span className="text-sm font-semibold text-haze">{t("app.chart.city_label")}</span>
            <CityPicker value={city} onChange={setCity} />
            <p className={help}>{t("app.chart.city_help")}</p>
            <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="self-start text-xs text-muted">{t("app.chart.city_credit")}</a>
          </div>

          <div className="field">
            <span className="text-sm font-semibold text-haze">{t("app.chart.calc_label")}</span>
            <Segmented label={t("app.chart.calc_label")} value={calcAs} options={[["male", t("app.chart.calc_male")], ["female", t("app.chart.calc_female")]]} onChange={setCalcAs} />
            <p className={help}>{t("app.chart.calc_help")}</p>
          </div>

          {extra}

          <div className="flex items-start gap-3 rounded-2xl border border-nebula bg-ink px-4 py-3">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="mt-0.5 flex-none text-accent"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
            <p className={help}>{note}</p>
          </div>

          {missing && !badDate ? <p role="alert" className="m-0 text-sm text-error">{t("app.chart.error_fields")}</p> : null}
          {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
          <div className="flex flex-col gap-2 lg:flex-row">
            <button type="submit" disabled={busy} className="btn-primary min-h-12 px-6 max-lg:w-full">{submitLabel}</button>
            {onCancel ? <button type="button" onClick={onCancel} className="btn-ghost min-h-12 px-6">{t("app.chart.cancel")}</button> : null}
          </div>
        </>
      )}
    </form>
  );
}
