import { formatDate } from "@astro/copy/dates";
import { localDay } from "@astro/draw";
import { expressionNumber } from "@astro/numbers";
import { useId, useMemo, useState, type FormEvent } from "react";
import { localTimeZone, postJson } from "@/lib/client";
import { ApiError } from "../api";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";

// Numbers, Part A (spec 2026-12-09-numbers, boards N2, N5, N6). Its own tab, separate from the tarot reading. Free:
// the number of the day only. Every number has the same chance in any draw: this page never says otherwise, and the
// fixed line under it says so plainly.

type CalculateAs = "male" | "female";

interface Profile {
  birth: string;
  calculateAs: CalculateAs;
  expression: number | null;
  sounds: boolean;
}

interface Me {
  profile: Profile | null;
  nextChangeAt: string | null;
}

interface Today {
  date: string;
  numberOfTheDay: number;
  personalDay: number;
}

const PD_KEYS = ["app.numbers.pd_1", "app.numbers.pd_2", "app.numbers.pd_3", "app.numbers.pd_4", "app.numbers.pd_5", "app.numbers.pd_6", "app.numbers.pd_7", "app.numbers.pd_8", "app.numbers.pd_9"] as const;
const PASS_KEYS = ["app.numbers.pass_four", "app.numbers.pass_sets", "app.numbers.pass_why", "app.numbers.pass_core", "app.numbers.pass_date", "app.numbers.pass_week"] as const;

const help = "m-0 text-[13px] leading-relaxed text-haze";

function Header({ title, intro }: { title: string; intro?: string }) {
  const { t } = useSession();
  return (
    <div className="flex flex-col gap-1.5">
      <p className="eyebrow text-accent">{t("app.numbers.eyebrow")}</p>
      <h1 className="m-0 font-display text-4xl font-medium">{title}</h1>
      {intro ? <p className="m-0 max-w-[560px] text-sm leading-relaxed text-haze">{intro}</p> : null}
    </div>
  );
}

/** The fixed line on every Numbers screen (spec §8.1). */
const Disclaimer = () => <p className="m-0 text-xs leading-relaxed text-muted">{useSession().t("app.numbers.disclaimer")}</p>;

const Lock = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="flex-none">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

/** "About these numbers" (board N6): how they're made, what they can't do, and the helpline. */
function About() {
  const { t } = useSession();
  return (
    <details className="group rounded-[18px] border border-nebula bg-ink px-4 py-3">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold">
        {t("app.numbers.about_title")}
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="text-haze transition-transform group-open:rotate-180 motion-reduce:transition-none"><path d="M6 9l6 6 6-6" /></svg>
      </summary>
      <div className="flex flex-col gap-4 pb-2 pt-2">
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-sm font-semibold">{t("app.numbers.about_how_title")}</h3>
          <p className={help}>{t("app.numbers.about_how")}</p>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-sm font-semibold">{t("app.numbers.about_cant_title")}</h3>
          <p className={help}>{t("app.numbers.about_cant")}</p>
        </div>
        <div className="flex flex-col gap-1">
          <h3 className="m-0 text-sm font-semibold">{t("app.numbers.about_same_title")}</h3>
          <p className={help}>{t("app.numbers.about_same")}</p>
        </div>
        <div className="flex flex-col gap-1.5 rounded-xl border border-nebula bg-night/60 p-3">
          <h3 className="m-0 text-sm font-semibold">{t("app.numbers.help_title")}</h3>
          <p className={help}>
            {t("app.numbers.help_line")} <a href="tel:18006668668">1800-6-668-668</a>
          </p>
          <p className={help}>
            {t("app.numbers.help_chat")} <a href="https://www.ncpg.org.sg" target="_blank" rel="noopener noreferrer">ncpg.org.sg</a>
          </p>
        </div>
      </div>
    </details>
  );
}

function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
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

/** Set-up and edit form (board N5). The name never leaves this device: only its Expression number is sent. */
function SetupForm({ initial, today, busy, error, onSubmit, onCancel }: { initial: Profile | null; today: string; busy: boolean; error: string | null; onSubmit: (p: Profile) => void; onCancel?: () => void }) {
  const { t } = useSession();
  const id = useId();
  const [birth, setBirth] = useState(initial?.birth ?? "");
  const [calc, setCalc] = useState<CalculateAs>(initial?.calculateAs ?? "female");
  const [name, setName] = useState("");
  const [sounds, setSounds] = useState(initial?.sounds ?? true);
  const [understood, setUnderstood] = useState(initial !== null);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = useMemo(() => (name.trim() ? expressionNumber(name) : undefined), [name]);
  // Editing with the name left blank keeps the saved number.
  const expression = typed === undefined ? (initial?.expression ?? null) : typed;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!birth || !understood) return setProblem(t("app.numbers.error_fields"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth < "1900-01-01" || birth > today) return setProblem(t("app.numbers.error_date"));
    setProblem(null);
    onSubmit({ birth, calculateAs: calc, expression, sounds });
  };

  const shown = problem ?? error;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-birth`} className="text-sm font-semibold text-haze">{t("app.numbers.birth_label")}</label>
        <input id={`${id}-birth`} type="date" className="input" min="1900-01-01" max={today} value={birth} onChange={(e) => setBirth(e.target.value)} required />
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-haze">{t("app.numbers.calc_label")}</span>
        <Segmented
          label={t("app.numbers.calc_label")}
          value={calc}
          options={[["male", t("app.numbers.calc_male")], ["female", t("app.numbers.calc_female")]] as const}
          onChange={setCalc}
        />
        <p className={help}>{t("app.numbers.calc_help")}</p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="text-sm font-semibold text-haze">{t("app.numbers.name_label")}</label>
        <input id={`${id}-name`} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("app.numbers.name_placeholder")} autoComplete="off" maxLength={120} />
        <p className={help}>
          {typed === null ? t("app.numbers.name_none") : initial?.expression != null && typed === undefined ? t("app.numbers.name_kept", { n: String(initial.expression) }) : t("app.numbers.name_help")}
        </p>
      </div>

      <div className="flex items-center justify-between gap-4 rounded-2xl border border-nebula bg-ink px-4 py-3">
        <div className="flex flex-col gap-0.5">
          <span id={`${id}-sounds`} className="text-[15px] font-semibold">{t("app.numbers.sounds_label")}</span>
          <span className={help}>{t("app.numbers.sounds_help")}</span>
        </div>
        <button type="button" role="switch" aria-checked={sounds} aria-labelledby={`${id}-sounds`} onClick={() => setSounds(!sounds)} className={`relative h-8 w-[52px] flex-none rounded-full border-0 ${sounds ? "bg-accent" : "bg-nebula"}`}>
          <span aria-hidden="true" className={`absolute top-[3px] size-[26px] rounded-full bg-moon shadow transition-[left] duration-200 motion-reduce:transition-none ${sounds ? "left-[23px]" : "left-[3px]"}`} />
        </button>
      </div>

      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 size-5 flex-none accent-accent" />
        <span className="text-[13.5px] leading-relaxed text-moon">{t("app.numbers.understood")}</span>
      </label>

      <p className="m-0 flex items-start gap-2 text-[12.5px] leading-relaxed text-haze">
        <Lock />
        {t("app.numbers.privacy")}
      </p>

      {shown ? <p role="alert" className="m-0 text-sm text-error">{shown}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn-primary min-h-12 flex-1">{t(initial ? "app.numbers.save_changes" : "app.numbers.save")}</button>
        {onCancel ? <button type="button" onClick={onCancel} className="btn-ghost">{t("app.numbers.cancel")}</button> : null}
      </div>
    </form>
  );
}

/** The free view (board N2): the number of the day, then what the Daily pass adds. */
function DayCard() {
  const { t } = useSession();
  const { data, error } = useData<Today>("/api/numbers/today");
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  const line = PD_KEYS[data.personalDay - 1];
  return (
    <section aria-labelledby="nd-h" className="flex items-center gap-4 rounded-[18px] border border-nebula bg-ink p-4">
      <div className="flex size-[72px] flex-none items-center justify-center rounded-full border-[1.5px] border-accent text-[34px] font-medium" aria-hidden="true">{data.numberOfTheDay}</div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 id="nd-h" className="m-0 text-[15px] font-semibold">
            {t("app.numbers.day_label")}
            <span className="sr-only">: {data.numberOfTheDay}</span>
          </h2>
          <span className="text-xs text-muted">{t("app.numbers.free")}</span>
        </div>
        <p className="m-0 font-mono text-[11px] uppercase tracking-[0.06em] text-haze">{t("app.numbers.personal_day", { n: String(data.personalDay) })}</p>
        {line ? <p className="m-0 text-[13.5px] leading-relaxed text-haze">{t(line)}</p> : null}
      </div>
    </section>
  );
}

function PassList() {
  const { t } = useSession();
  return (
    <section aria-labelledby="pass-h" className="flex flex-col">
      <h2 id="pass-h" className="eyebrow m-0 mb-1 text-accent">{t("app.numbers.pass_title")}</h2>
      <ul className="m-0 list-none p-0">
        {PASS_KEYS.map((k) => (
          <li key={k} className="flex min-h-11 items-center gap-3 border-b border-nebula text-haze">
            <Lock />
            <span className="text-sm text-moon">{t(k)}</span>
          </li>
        ))}
      </ul>
      <p className={`${help} mt-3`}>{t("app.numbers.pass_soon")}</p>
      <p className={`${help} mt-1.5`}>{t("app.numbers.pass_note")}</p>
    </section>
  );
}

function AccountNumbers() {
  const { t, user } = useSession();
  const { data, error: loadError } = useData<Me>("/api/numbers/me");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const tz = user?.timeZone ?? localTimeZone();
  if (loadError) return <Failed error={loadError} />;
  if (!data) return <Loading />;
  const today = localDay(new Date(), tz);
  const limit = (iso: string | null) => (iso ? t("app.numbers.limit", { date: formatDate(iso, tz, t.locale) }) : null);

  const save = async (p: Profile) => {
    setBusy(true);
    setError(null);
    const res = await postJson<{ nextChangeAt?: string | null }>("/api/numbers/me", { ...p, understood: true }, {}, "PUT");
    setBusy(false);
    if (res.status === 409) return setError(limit(res.data.nextChangeAt ?? null));
    if (!res.ok) return setError(t(res.status === 400 ? "app.numbers.error_date" : "app.numbers.error_save"));
    setEditing(false);
    refreshData();
  };

  const turnOff = async () => {
    setBusy(true);
    const res = await postJson("/api/numbers/me", {}, {}, "DELETE");
    setBusy(false);
    setTurningOff(false);
    if (!res.ok) return setError(t("app.numbers.error_save"));
    refreshData();
  };

  if (!data.profile || editing) {
    const blocked = data.profile ? data.nextChangeAt : null;
    return (
      <div data-page className="flex max-w-[560px] flex-col gap-6">
        <Header title={t("app.numbers.setup_title")} intro={data.profile ? t("app.numbers.limit_rule") : t("app.numbers.setup_intro")} />
        {blocked ? (
          <>
            <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{limit(blocked)}</p>
            <button type="button" onClick={() => setEditing(false)} className="btn-ghost self-start">{t("app.numbers.cancel")}</button>
          </>
        ) : (
          <SetupForm initial={data.profile} today={today} busy={busy} error={error} onSubmit={(p) => void save(p)} onCancel={data.profile ? () => setEditing(false) : undefined} />
        )}
        <Disclaimer />
      </div>
    );
  }

  return (
    <div data-page className="flex max-w-[560px] flex-col gap-6">
      <Header title={t("app.numbers.title")} />
      <DayCard />
      <PassList />
      <About />
      <Disclaimer />
      <div className="flex flex-col gap-3 border-t border-nebula pt-5">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setError(null); setEditing(true); }} className="btn-ghost">{t("app.numbers.edit")}</button>
          {turningOff ? null : <button type="button" onClick={() => setTurningOff(true)} className="btn-ghost border-error/60 text-error">{t("app.numbers.off")}</button>}
        </div>
        {turningOff ? (
          <div role="alertdialog" aria-labelledby="nb-off" className="flex flex-col gap-3 rounded-2xl border border-error/40 bg-ink p-4">
            <p id="nb-off" className="m-0 text-sm leading-relaxed">{t("app.numbers.off_confirm")}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void turnOff()} className="btn-primary flex-1 bg-error">{t("app.numbers.off_yes")}</button>
              <button type="button" onClick={() => setTurningOff(false)} className="btn-ghost flex-1">{t("app.numbers.cancel")}</button>
            </div>
          </div>
        ) : null}
        {error ? <p role="alert" className="m-0 text-sm text-error">{error}</p> : null}
      </div>
    </div>
  );
}

function GuestNumbers() {
  const { t } = useSession();
  return (
    <div data-page className="flex max-w-[560px] flex-col gap-6">
      <Header title={t("app.numbers.title")} intro={t("app.numbers.guest_body")} />
      <a href="/sign-up" className="btn-primary min-h-12">{t("app.numbers.guest_signup")}</a>
      <About />
      <Disclaimer />
    </div>
  );
}

export default function NumbersPage() {
  const { t, user, features } = useSession();
  useTitle(t("app.numbers.meta"));
  if (!features?.numbers) return <Failed error={new ApiError(404, "not_found")} />;
  return user ? <AccountNumbers /> : <GuestNumbers />;
}
