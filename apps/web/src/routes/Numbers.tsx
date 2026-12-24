import { formatMoney } from "@astro/app-core/paid/money";
import { formatDate, weekdayOf } from "@astro/copy/dates";
import { localDay } from "@astro/draw";
import { expressionNumber, type FourDigitPick, type PersonalResult, type SetPick } from "@astro/numbers";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { DatePicker } from "@/components/DatePicker";
import { localTimeZone, postJson } from "@/lib/client";
import { ApiError } from "../api";
import { Failed, Loading, refreshData, useData } from "../data";
import { useSession, useTitle } from "../session";
import { PageHead } from "../shell/PageHead";
import { hero } from "../world/hero";
import { checkoutUrl } from "./Ask";

// Numbers (spec 2026-12-09-numbers, boards N2–N6). Its own tab, separate from the tarot reading. Free: the number of
// the day only; the Daily pass opens the top 5 lists, the reasons and the week ahead (Part B1). Every number has the
// same chance in any draw: this page never says otherwise, and the fixed line under it says so plainly.

type CalculateAs = "male" | "female";

export interface Profile {
  birth: string;
  calculateAs: CalculateAs;
  expression: number | null;
  sounds: boolean;
}

interface Me {
  profile: Profile | null;
  nextChangeAt: string | null;
  /** Whether the person has any "Feels right" / "Not for me" marks. */
  taste?: boolean;
}

/** A "Feels right" (1) or "Not for me" (−1) mark, or none (0). */
type Vote = 1 | -1 | 0;
type Marks = Record<"four" | "sets", Record<number, 1 | -1>>;

export interface Today {
  date: string;
  numberOfTheDay: number;
  personalDay: number;
  /** Free (owner, 10 Dec): the #5 of each list; the pass has the full top 5. */
  freePick: { fourDigit: string; set: { main: number[]; extra: number }; marks?: { fourDigit: Vote; set: Vote } };
}

/** Sends one mark; the answer has today's marks. Only the app's own accounts can mark (not Telegram). */
async function sendMark<T>(format: "four" | "sets", rank: number, vote: Vote): Promise<T | null> {
  const res = await postJson<T>("/api/numbers/mark", { format, rank, vote });
  return res.ok ? res.data : null;
}

/**
 * "Feels right" / "Not for me" on one pick (16 Dec). It shapes the person's lists from tomorrow and changes nothing about
 * any draw; tapping the chosen answer again takes it back.
 */
function Feel({ question, value, onMark }: { question: string; value: Vote; onMark: (v: Vote) => Promise<boolean> }) {
  const { t } = useSession();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const choose = async (v: 1 | -1) => {
    setBusy(true);
    setFailed(false);
    setFailed(!(await onMark(value === v ? 0 : v)));
    setBusy(false);
  };
  return (
    <section aria-labelledby={id} className="flex flex-col gap-1.5">
      <h3 id={id} className="m-0 text-[16px] font-normal">{question}</h3>
      <div className="-mx-3 -my-1.5 flex">
        {([[1, "app.numbers.feel_yes"], [-1, "app.numbers.feel_no"]] as const).map(([v, key]) => (
          <button key={v} type="button" aria-pressed={value === v} disabled={busy} onClick={() => void choose(v)} className="word-tab">
            {t(key)}
          </button>
        ))}
      </div>
      <p role="status" className={`${help} empty:hidden ${failed ? "text-error" : ""}`}>{failed ? t("app.numbers.feel_failed") : value ? t("app.numbers.feel_noted") : ""}</p>
    </section>
  );
}

/** The small tag on a marked row. */
const MarkTag = ({ vote }: { vote: 1 | -1 }) => {
  const { t } = useSession();
  return <span className={`rounded-full px-2 py-0.5 text-[11.5px] ${vote > 0 ? "bg-accent/15 text-accent" : "bg-nebula text-haze"}`}>{t(vote > 0 ? "app.numbers.feel_yes" : "app.numbers.feel_no")}</span>;
};

const PD_KEYS = ["app.numbers.pd_1", "app.numbers.pd_2", "app.numbers.pd_3", "app.numbers.pd_4", "app.numbers.pd_5", "app.numbers.pd_6", "app.numbers.pd_7", "app.numbers.pd_8", "app.numbers.pd_9"] as const;
const PASS_KEYS = ["app.numbers.pass_four", "app.numbers.pass_sets", "app.numbers.pass_why", "app.numbers.pass_core", "app.numbers.pass_date", "app.numbers.pass_week"] as const;

export const help = "m-0 text-[13px] leading-relaxed text-haze";

export function Header({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <PageHead title={title} />
      {intro ? <p className="m-0 page-narrow leading-relaxed text-haze">{intro}</p> : null}
    </div>
  );
}

/** The number of the day inside the glass world (Horizon, stage 3); a plain ring where the world isn't shown. */
function DayOrb({ n, small = false }: { n: number; small?: boolean }) {
  const world = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (world.current) hero.set({ edge: world.current, light: null, dial: !small });
    return () => hero.set(null);
  }, [small]);
  return <span ref={world} aria-hidden="true" className={`day-orb ${small ? "day-orb-small" : ""}`}><span>{n}</span></span>;
}

/** A choice between a few words, the chosen one underlined. */
export function Words<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-3 flex">
      {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)} className="word-tab">{text}</button>)}
    </div>
  );
}

/** The fixed line on every Numbers screen (spec §8.1). */
export const Disclaimer = () => <p className="m-0 text-xs leading-relaxed text-muted">{useSession().t("app.numbers.disclaimer")}</p>;

const Lock = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="flex-none">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

/** "About these numbers" (board N6): how they're made, what they can't do, and the helpline. */
export function About() {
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

export function Segmented<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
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
export function SetupForm({ initial, today, busy, error, onSubmit, onCancel, adult = false, privacy, submitLabel, extra }: {
  initial: Profile | null; today: string; busy: boolean; error: string | null; onSubmit: (p: Profile) => void; onCancel?: () => void;
  /** Telegram (no accounts there): also ask "I'm 18 or older". */
  adult?: boolean;
  /** A privacy note in place of the account one, and the button's own text. */
  privacy?: string;
  submitLabel?: string;
  /** Shown above the privacy note (Telegram's "Remember on this phone"). */
  extra?: ReactNode;
}) {
  const { t } = useSession();
  const id = useId();
  const [birth, setBirth] = useState(initial?.birth ?? "");
  const [calc, setCalc] = useState<CalculateAs>(initial?.calculateAs ?? "female");
  const [name, setName] = useState("");
  const [sounds, setSounds] = useState(initial?.sounds ?? true);
  const [understood, setUnderstood] = useState(initial !== null);
  const [grown, setGrown] = useState(!adult || initial !== null);
  const [problem, setProblem] = useState<string | null>(null);
  const typed = useMemo(() => (name.trim() ? expressionNumber(name) : undefined), [name]);
  // Editing with the name left blank keeps the saved number.
  const expression = typed === undefined ? (initial?.expression ?? null) : typed;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!birth || !understood || !grown) return setProblem(t("app.numbers.error_fields"));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth < "1900-01-01" || birth > today) return setProblem(t("app.numbers.error_date"));
    setProblem(null);
    onSubmit({ birth, calculateAs: calc, expression, sounds });
  };

  const shown = problem ?? error;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <DatePicker id={`${id}-birth`} label={t("app.numbers.birth_label")} value={birth} onChange={setBirth} min="1900-01-01" max={today} />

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

      {adult ? (
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <input type="checkbox" checked={grown} onChange={(e) => setGrown(e.target.checked)} className="mt-0.5 size-5 flex-none accent-accent" />
          <span className="text-[13.5px] leading-relaxed text-moon">{t("app.tg.adult")}</span>
        </label>
      ) : null}

      {extra}

      <p className="m-0 flex items-start gap-2 text-[12.5px] leading-relaxed text-haze">
        <Lock />
        {privacy ?? t("app.numbers.privacy")}
      </p>

      {shown ? <p role="alert" className="m-0 text-sm text-error">{shown}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="btn-primary min-h-12 flex-1">{submitLabel ?? t(initial ? "app.numbers.save_changes" : "app.numbers.save")}</button>
        {onCancel ? <button type="button" onClick={onCancel} className="btn-ghost">{t("app.numbers.cancel")}</button> : null}
      </div>
    </form>
  );
}

/** The free view (board N2): the number of the day, then what the Daily pass adds. */
function DayCard() {
  const { data, error } = useData<Today>("/api/numbers/today");
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return <DayView data={data} />;
}

/** The number of the day and the free pick (also on Telegram's Numbers page). */
export function DayView({ data }: { data: Today }) {
  const { t } = useSession();
  const line = PD_KEYS[data.personalDay - 1];
  const pick = data.freePick;
  const [marks, setMarks] = useState(pick.marks);
  useEffect(() => setMarks(pick.marks), [pick.marks]); // refreshed from the server (e.g. after Reset my taste)
  // The free pick is #5 of each list.
  const mark = (format: "four" | "sets") => async (v: Vote) => {
    const out = await sendMark<{ freeMarks: { fourDigit: Vote; set: Vote } }>(format, 5, v);
    if (out) setMarks(out.freeMarks);
    return !!out;
  };
  return (
    <>
    <section aria-labelledby="nd-h" className="day">
      <DayOrb n={data.numberOfTheDay} />
      <div className="day-words">
        <div className="flex flex-wrap justify-center gap-x-2.5 text-haze">
          <h2 id="nd-h" className="m-0 text-base font-normal">
            {t("app.numbers.day_label")}
            <span className="sr-only">: {data.numberOfTheDay}</span>
          </h2>
          <span aria-hidden="true">·</span>
          <p className="m-0">{t("app.numbers.personal_day", { n: String(data.personalDay) })}</p>
        </div>
        {line ? <p className="m-0 text-[22px] leading-snug text-balance">{t(line)}</p> : null}
      </div>
    </section>
    <section aria-labelledby="fp-h" className="flex flex-col gap-3.5 border-t border-[rgb(206_222_255/0.14)] pt-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="fp-h" className="m-0 text-[17px] font-medium">{t("app.numbers.free_pick_title")}</h2>
        <span className="text-[27px] leading-none tracking-[0.1em]"><span className="sr-only">{t("app.numbers.format_four")}: </span><span>{pick.fourDigit}</span></span>
      </div>
      <div className="flex justify-between">
        <span className="sr-only">{t("app.numbers.format_sets")}: </span>
        <span className="sr-only">{pick.set.main.join(" ")}</span>
        {pick.set.main.map((n) => <span key={n} aria-hidden="true" className="ball">{n}</span>)}
        <span className="ball ball-extra">
          <span aria-hidden="true">+{pick.set.extra}</span>
          <span className="sr-only">{t("app.numbers.extra_sr", { n: String(pick.set.extra) })}</span>
        </span>
      </div>
      <p className={help}>{t("app.numbers.free_pick_note")}</p>
      {marks ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-10">
          <Feel question={t("app.numbers.feel_q_four", { n: pick.fourDigit })} value={marks.fourDigit} onMark={mark("four")} />
          <Feel question={t("app.numbers.feel_q_set")} value={marks.set} onMark={mark("sets")} />
        </div>
      ) : null}
    </section>
    </>
  );
}

interface Pass {
  active: { endsOn: string; daysLeft: number } | null;
  currency: "sgd" | "usd";
  prices: Record<"14" | "30", number | null>;
  state: "open" | "paused";
}

export type Full = PersonalResult & { pass: NonNullable<Pass["active"]>; marks?: Marks };

/**
 * What the Daily pass adds, and buying one (board N2). The price comes from the server; Stripe takes the payment. In
 * Telegram (routes/TgNumbers.tsx) the price is in Stars and `onBuy` opens Telegram's payment sheet instead.
 */
export function PassList({ pass, waiting, priceText, onBuy }: {
  pass: { prices: Pass["prices"]; state: Pass["state"]; currency?: Pass["currency"] };
  waiting: boolean;
  priceText?: (amount: number) => string;
  /** Telegram: buys the pass and says what went wrong, if anything. */
  onBuy?: (days: 14 | 30) => Promise<"verify" | "failed" | null>;
}) {
  const { t } = useSession();
  const [days, setDays] = useState<"14" | "30">(pass.prices["30"] !== null ? "30" : "14");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"verify" | "failed" | null>(null);
  const price = pass.prices[days];
  const open = pass.state === "open";

  const buy = async () => {
    setBusy(true);
    setError(null);
    if (onBuy) {
      const failed = await onBuy(Number(days) as 14 | 30);
      setBusy(false);
      return void setError(failed);
    }
    const res = await postJson<{ url: string }>("/api/pass/checkout", { days: Number(days) });
    const url = res.ok ? checkoutUrl(res.data.url) : null;
    if (url) return window.location.assign(url);
    setBusy(false);
    setError((res.data as { error?: string }).error === "email_not_verified" ? "verify" : "failed");
  };

  return (
    <section aria-labelledby="pass-h" className="flex flex-col gap-4">
      <div className="flex flex-col">
        <h2 id="pass-h" className="m-0 mb-1 text-[17px] font-medium">{t("app.numbers.pass_title")}</h2>
        <ul className="m-0 list-none p-0">
          {/* Telegram has no page for other dates (nothing is kept there), so it isn't offered. */}
          {PASS_KEYS.filter((k) => !onBuy || k !== "app.numbers.pass_date").map((k) => (
            <li key={k} className="flex min-h-11 items-center gap-3 border-b border-nebula text-haze">
              <Lock />
              <span className="text-sm text-moon">{t(k)}</span>
            </li>
          ))}
        </ul>
      </div>
      {waiting ? <p role="status" className="m-0 rounded-xl bg-accent/8 px-4 py-3 text-sm text-moon">{t("app.numbers.pass_waiting")}</p> : null}
      {open ? (
        <div className="flex flex-col gap-3 rounded-[18px] border border-nebula bg-ink p-4">
          <p className="m-0 text-[14.5px] leading-relaxed">{t("app.numbers.pass_offer")}</p>
          <Segmented
            label={t("app.numbers.pass_length")}
            value={days}
            options={(["14", "30"] as const).filter((d) => pass.prices[d] !== null).map((d) => [d, t(d === "14" ? "app.numbers.pass_14" : "app.numbers.pass_30")] as const)}
            onChange={setDays}
          />
          {price !== null ? (
            <p className="m-0 flex justify-between text-sm text-haze">
              <span>{t(days === "14" ? "app.numbers.pass_name_14" : "app.numbers.pass_name_30")}</span>
              <span className="text-moon">{priceText ? priceText(price) : formatMoney(price, pass.currency ?? "sgd")}</span>
            </p>
          ) : null}
          <button type="button" disabled={busy || price === null} onClick={() => void buy()} className="btn-primary min-h-12">{t("app.numbers.pass_buy")}</button>
          {error ? <p role="alert" className="m-0 text-sm text-error">{t(error === "verify" ? "app.ask.verify_email" : "app.numbers.pass_error")}</p> : null}
          <p className={help}>{t("app.numbers.pass_terms")} {t("app.numbers.pass_note")}</p>
        </div>
      ) : (
        <>
          <p className={help}>{t("app.numbers.pass_soon")}</p>
          <p className={help}>{t("app.numbers.pass_note")}</p>
        </>
      )}
    </section>
  );
}

export const EL_KEYS = { water: "app.numbers.el_water", fire: "app.numbers.el_fire", wood: "app.numbers.el_wood", metal: "app.numbers.el_metal", earth: "app.numbers.el_earth" } as const;
const SOUND_KEYS: Record<number, "app.numbers.r_sound_8" | "app.numbers.r_sound_9" | "app.numbers.r_sound_6" | "app.numbers.r_sound_4"> = { 8: "app.numbers.r_sound_8", 9: "app.numbers.r_sound_9", 6: "app.numbers.r_sound_6", 4: "app.numbers.r_sound_4" };

export type Pick = { kind: "four"; rank: number; p: FourDigitPick } | { kind: "sets"; rank: number; p: SetPick };

/** Each reason a digit earned (or lost) points, in words (board N4). */
function useReason(full: Full) {
  const { t } = useSession();
  const c = full.core;
  const el = t(EL_KEYS[c.kuaElement]);
  const day = t("app.numbers.day_element", { stem: c.dayStem, el: t(EL_KEYS[c.dayElement]) });
  return (reason: PersonalResult["digits"][number]["why"][number][0], digit: number, points: number): string => {
    switch (reason) {
      case "lifePath": return t("app.numbers.r_life_path", { n: String(c.lifePath) });
      case "personalDay": return t("app.numbers.r_personal_day", { n: String(c.personalDay) });
      case "personalYear": return t("app.numbers.r_personal_year", { n: String(c.personalYear) });
      case "personalMonth": return t("app.numbers.r_personal_month", { n: String(c.personalMonth) });
      case "birthDay": return t("app.numbers.r_birth_day", { n: String(c.birthDay) });
      case "expression": return t("app.numbers.r_expression", { n: String(c.expression ?? "") });
      case "kuaOwn": return t("app.numbers.r_kua_own", { el });
      case "kuaFeeder": return t("app.numbers.r_kua_feeder", { el });
      case "kuaDrain": return t("app.numbers.r_kua_drain", { el });
      case "dayFeedsKua": return t("app.numbers.r_day_feeds_kua", { day });
      case "dayClashesKua": return t("app.numbers.r_day_clashes_kua", { day });
      case "loShuMissing": return t("app.numbers.r_lo_shu_missing");
      case "sounds": return SOUND_KEYS[digit] ? t(SOUND_KEYS[digit]) : "";
      case "taste": return t(points > 0 ? "app.numbers.r_taste_up" : "app.numbers.r_taste_down", { d: String(digit) });
    }
  };
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** One digit's points, layer by layer. */
function DigitBlock({ full, digit, reason }: { full: Full; digit: number; reason: ReturnType<typeof useReason> }) {
  const { t } = useSession();
  const d = full.digits[digit]!;
  return (
    <section className="flex flex-col gap-1 rounded-2xl border border-nebula bg-ink p-4">
      <h3 className="m-0 flex justify-between text-[15px] font-semibold">
        <span>{t("app.numbers.why_digit", { d: String(digit) })}</span>
        <span className="text-haze">{d.score === 1 ? t("app.numbers.why_pt") : t("app.numbers.why_pts", { n: String(d.score) })}</span>
      </h3>
      {d.why.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {d.why.map(([r, pts], i) => (
            <li key={i} className="flex min-h-9 items-center justify-between gap-3 border-b border-nebula/60 text-[13.5px] text-haze last:border-0">
              <span>{reason(r, digit, pts)}</span>
              <span className={pts < 0 ? "text-error" : "text-moon"}>{signed(pts)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={help}>{t("app.numbers.why_none")}</p>
      )}
    </section>
  );
}

/** Why this number (board N4): every point behind one pick, the feng shui of the day, and the digits that just missed. */
function Why({ full, pick, onBack, vote, onMark }: { full: Full; pick: Pick; onBack?: () => void; vote?: Vote; onMark?: (v: Vote) => Promise<boolean> }) {
  const { t } = useSession();
  const reason = useReason(full);
  const heading = useRef<HTMLHeadingElement>(null);
  // Phones: the reasons replace the list, so focus moves to them. Desktop: they sit beside it, so focus stays put.
  useEffect(() => void (onBack && heading.current?.focus()), [onBack]);
  const c = full.core;
  const value = pick.kind === "four" ? pick.p.value : `${pick.p.main.join(" ")} ${t("app.numbers.extra", { n: String(pick.p.extra) })}`;
  const numbers = pick.kind === "four" ? [pick.p.value] : [...pick.p.main, pick.p.extra].map(String);
  const digits = [...new Set(numbers.join("").split("").map(Number))].sort((a, b) => full.digits[b]!.score - full.digits[a]!.score || a - b);
  const near = full.digits.map((d, i) => ({ i, score: d.score })).filter((d) => !digits.includes(d.i) && d.score !== 0).sort((a, b) => b.score - a.score).slice(0, 2);
  const lp = c.lifePath > 9 ? c.lifePath % 9 || 9 : c.lifePath;
  const Title = onBack ? "h1" : "h2";
  return (
    <div className="flex flex-col gap-5">
      {onBack ? <button type="button" onClick={onBack} className="btn-ghost self-start">‹ {t("app.numbers.why_back")}</button> : null}
      <div className="flex flex-col gap-1.5">
        <p className="eyebrow text-accent">{t("app.numbers.why_meta", { format: t(pick.kind === "four" ? "app.numbers.format_four" : "app.numbers.format_sets"), rank: String(pick.rank), n: String(pick.p.resonance) })}</p>
        <Title ref={heading} tabIndex={-1} className={`m-0 font-mono font-medium tracking-[0.08em] outline-none ${pick.kind === "four" ? "text-4xl" : onBack ? "text-2xl" : "text-xl"}`}>
          <span className="sr-only">{t("app.numbers.why_title")}: </span>
          {value}
        </Title>
      </div>
      {digits.map((d) => <DigitBlock key={d} full={full} digit={d} reason={reason} />)}
      {pick.kind === "four" ? (
        <section className="flex flex-col gap-1">
          <h3 className="m-0 text-[15px] font-semibold">{t("app.numbers.why_whole_title")}</h3>
          {pick.p.sumIsA ? <p className={help}>{t("app.numbers.why_whole_a", { n: String(lp) })} · +2</p> : null}
          {pick.p.sumIsB ? <p className={help}>{t("app.numbers.why_whole_b", { n: String(c.personalDay) })} · +2</p> : null}
          {/* How pattern numbers are worked out is for the portal only (owner, 20 Dec); people see this one line. */}
          {pick.p.pattern ? <p className={help}>{t("app.numbers.why_pattern")} · +{pick.p.pattern}</p> : null}
          {!pick.p.sumIsA && !pick.p.sumIsB && !pick.p.pattern ? <p className={help}>{t("app.numbers.why_whole_none")}</p> : null}
        </section>
      ) : (
        <p className={help}>{t("app.numbers.why_sets_note")}</p>
      )}
      <section className="flex flex-col gap-1">
        <h3 className="m-0 text-[15px] font-semibold">{t("app.numbers.why_fs_title")}</h3>
        <p className={help}>{t("app.numbers.why_fs", { kua: String(c.kua), el: t(EL_KEYS[c.kuaElement]), day: t("app.numbers.day_element", { stem: c.dayStem, el: t(EL_KEYS[c.dayElement]) }) })}</p>
      </section>
      {near.length ? (
        <section className="flex flex-col gap-2">
          <h3 className="m-0 text-[15px] font-semibold">{t("app.numbers.why_near_title")}</h3>
          {near.map((d) => <DigitBlock key={d.i} full={full} digit={d.i} reason={reason} />)}
        </section>
      ) : null}
      {onMark ? <Feel key={`${pick.kind}${pick.rank}`} question={pick.kind === "four" ? t("app.numbers.feel_q_four", { n: pick.p.value }) : t("app.numbers.feel_q_set")} value={vote ?? 0} onMark={onMark} /> : null}
      <p className="m-0 text-xs leading-relaxed text-muted">{t("app.numbers.why_note")}</p>
    </div>
  );
}

const asPicks = (r: { fourDigit: FourDigitPick[]; sets: SetPick[] }, format: "four" | "sets"): Pick[] =>
  format === "four" ? r.fourDigit.map((p, i) => ({ kind: "four", rank: i + 1, p })) : r.sets.map((p, i) => ({ kind: "sets", rank: i + 1, p }));

/** A top 5 list, ranked by resonance. With `onOpen`, each row opens its reasons; `chosen` marks the one shown. */
export function PickList({ picks, onOpen, chosen, compact = false, marks }: { picks: Pick[]; onOpen?: (p: Pick) => void; chosen?: Pick | null; compact?: boolean; marks?: Record<number, 1 | -1> }) {
  const { t } = useSession();
  const row = "flex min-h-[60px] w-full items-center gap-3 border-0 border-b border-solid border-nebula px-1 text-left text-moon";
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {picks.map((pick) => {
        const inner = (
          <>
            <span className="w-4 text-[13px] text-muted">{pick.rank}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className={`font-mono ${pick.kind === "four" ? "text-[22px] tracking-[0.08em]" : compact ? "text-sm tracking-[0.02em]" : "text-base tracking-[0.08em]"}`}>{pick.kind === "four" ? pick.p.value : pick.p.main.join(" ")}</span>
                {pick.kind === "sets" ? (
                  <span className="rounded-full border border-dashed border-accent px-2 py-0.5 font-mono text-[13px] text-accent">
                    <span aria-hidden="true">{t("app.numbers.extra", { n: String(pick.p.extra) })}</span>
                    <span className="sr-only">{t("app.numbers.extra_sr", { n: String(pick.p.extra) })}</span>
                  </span>
                ) : null}
                {marks?.[pick.rank] ? <MarkTag vote={marks[pick.rank]!} /> : null}
              </span>
              <span aria-hidden="true" className="h-1 rounded bg-nebula">
                <span className="block h-1 rounded bg-accent" style={{ width: `${pick.p.resonance}%` }} />
              </span>
            </span>
            <span className="w-9 text-right text-[12.5px] text-haze">
              <span aria-hidden="true">{pick.p.resonance}</span>
              <span className="sr-only">{t("app.numbers.resonance_sr", { n: String(pick.p.resonance) })}</span>
            </span>
          </>
        );
        const on = chosen?.kind === pick.kind && chosen.rank === pick.rank;
        return (
          <li key={pick.rank}>
            {onOpen ? (
              <button type="button" aria-pressed={chosen === undefined ? undefined : on} onClick={() => onOpen(pick)} className={`${row} ${on ? "rounded-lg bg-accent/12" : "bg-transparent"}`}>
                {inner}
                {compact ? null : <Chevron />}
              </button>
            ) : (
              <div className={row}>{inner}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const Chevron = () => (
  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="flex-none text-muted">
    <path d="M9 6l6 6-6 6" />
  </svg>
);

/** A row that opens another Numbers screen. */
const NextLink = ({ href, label }: { href: string; label: string }) => (
  <a href={href} className="flex min-h-12 items-center justify-between rounded-xl border border-nebula px-3.5 text-[15px] font-medium text-moon no-underline">
    <span>{label}</span>
    <Chevron />
  </a>
);

const WIDE = "(min-width: 1024px)";
/** Desktop width (the side menu's breakpoint): the lists sit side by side with the reasons (board N7). */
const useWide = () =>
  useSyncExternalStore(
    (on) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => window.matchMedia(WIDE).matches
  );

/** With a Daily pass (boards N3, N7): the top 5 in both formats, the reasons, the core numbers and the week ahead. */
function PassNumbers() {
  const { data, error } = useData<Full>("/api/numbers/today/full");
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  return <FullView data={data} links />;
}

/** Everything the pass opens for one day. `links`: the app's own pages for the date and the history (not in Telegram). */
export function FullView({ data, links = false }: { data: Full; links?: boolean }) {
  const { t, user } = useSession();
  const tz = user?.timeZone ?? localTimeZone();
  const wide = useWide();
  const [format, setFormat] = useState<"four" | "sets">("four");
  const [open, setOpen] = useState<Pick | null>(null);
  const [marks, setMarks] = useState(data.marks);
  useEffect(() => setMarks(data.marks), [data.marks]);
  // Marks come only with the app's own answer (not Telegram's), so only there can a pick be marked.
  const markFor = (p: Pick) =>
    marks
      ? {
          vote: (marks[p.kind][p.rank] ?? 0) as Vote,
          onMark: async (v: Vote) => {
            const out = await sendMark<{ marks: Marks }>(p.kind, p.rank, v);
            if (out) setMarks(out.marks);
            return !!out;
          }
        }
      : {};
  if (open && !wide) return <Why full={data} pick={open} onBack={() => setOpen(null)} {...markFor(open)} />;
  const c = data.core;
  const left = data.pass.daysLeft <= 1 ? t("app.numbers.pass_last") : t("app.numbers.pass_left", { n: String(data.pass.daysLeft) });
  const sub = [formatDate(data.date, tz, t.locale), t("app.numbers.personal_day", { n: String(c.personalDay) }), t("app.numbers.day_element", { stem: c.dayStem, el: t(EL_KEYS[c.dayElement]) })].join(" · ");
  const shown = open ?? asPicks(data, "four")[0]!;
  // Under the lists: in the left column on desktop, under the one list on phones.
  const more = (
    <>
      <p className={help}>{t("app.numbers.resonance_note")}</p>
      <section aria-labelledby="core-h" className="flex flex-col gap-2">
        <h2 id="core-h" className="eyebrow m-0 text-accent">{t("app.numbers.core_title")}</h2>
        <dl className="m-0 grid grid-cols-3 gap-2">
          {[
            [t("app.numbers.core_life_path"), String(c.lifePath)],
            [t("app.numbers.core_kua"), `${c.kua} · ${t(EL_KEYS[c.kuaElement])}`],
            [t("app.numbers.core_lucky"), data.luckyDigits.join(" ")]
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1 rounded-xl border border-nebula bg-ink p-3">
              <dt className="text-xs text-haze">{k}</dt>
              <dd className="m-0 text-base">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section aria-labelledby="wk-h" className="flex flex-col gap-2">
        <h2 id="wk-h" className="eyebrow m-0 text-accent">{t("app.numbers.week_title")}</h2>
        <ol className="m-0 flex list-none gap-1.5 p-0">
          {data.week.map((d) => (
            <li key={d.date} className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl border border-nebula bg-ink px-0.5 py-2 text-xs">
              <span className="text-haze">{weekdayOf(new Date(`${d.date}T12:00:00Z`), "UTC", t.locale, true)}</span>
              <span className="text-base">{d.number}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <Header title={t("app.numbers.top_title")} intro={sub} />
          <p className="m-0 mt-1.5 text-[15px] text-gold">{left}</p>
        </div>
        <DayOrb n={data.numberOfTheDay} small />
      </div>
      {wide ? (
        // Desktop (board N7, cleaned up 11 Dec): both lists, then the core numbers and the week, on the left;
        // the reasons beside them, pinned while you scroll, so neither column ends early.
        <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-start gap-6">
          <div className="flex flex-col gap-5">
            {(["four", "sets"] as const).map((f) => (
              <section key={f} aria-labelledby={`top-${f}`} className="flex flex-col rounded-[18px] border border-nebula bg-ink p-4">
                <h2 id={`top-${f}`} className="eyebrow m-0 mb-1 text-accent">{t(f === "four" ? "app.numbers.format_four" : "app.numbers.format_sets")}</h2>
                <PickList picks={asPicks(data, f)} onOpen={setOpen} chosen={shown} compact marks={marks?.[f]} />
              </section>
            ))}
            {more}
          </div>
          <aside aria-live="polite" className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto rounded-[18px] border border-accent/30 bg-night p-4">
            <Why full={data} pick={shown} {...markFor(shown)} />
          </aside>
        </div>
      ) : (
        <>
          <Words label={t("app.numbers.format_label")} value={format} options={[["four", t("app.numbers.format_four")], ["sets", t("app.numbers.format_sets")]] as const} onChange={setFormat} />
          <PickList picks={asPicks(data, format)} onOpen={setOpen} marks={marks?.[format]} />
          {more}
        </>
      )}

      {links ? (
        <nav aria-label={t("app.numbers.title")} className="grid gap-2 sm:grid-cols-2">
          <NextLink href="/numbers/date" label={t("app.numbers.date_title")} />
          <NextLink href="/numbers/history" label={t("app.numbers.history_title")} />
        </nav>
      ) : null}
    </div>
  );
}

/** The Numbers home after set-up: the pass view with an active pass, otherwise the free number and the offer. */
function NumbersHome() {
  const { t } = useSession();
  // Back from Stripe: the server asks Stripe directly, so the pass opens without waiting for the webhook.
  const [back] = useState(() => new URLSearchParams(window.location.search).get("pass") === "back");
  useEffect(() => {
    if (back) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [back]);
  const { data, error } = useData<Pass>(back ? "/api/pass?back=1" : "/api/pass");
  const [tries, setTries] = useState(0);
  const waiting = back && !!data && !data.active;
  useEffect(() => {
    if (!waiting || tries >= 10) return;
    const id = window.setTimeout(() => (setTries((n) => n + 1), refreshData()), 4000);
    return () => window.clearTimeout(id);
  }, [waiting, tries, data]);
  if (error) return <Failed error={error} />;
  if (!data) return <Loading />;
  if (data.active) return <PassNumbers />;
  return (
    <>
      <Header title={t("app.numbers.title")} />
      <div className="numbers-home">
        <DayCard />
        <PassList pass={data} waiting={waiting} />
      </div>
    </>
  );
}

function AccountNumbers() {
  const { t, user } = useSession();
  const { data, error: loadError } = useData<Me>("/api/numbers/me");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [reset, setReset] = useState(false);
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

  const resetTaste = async () => {
    setBusy(true);
    const res = await postJson("/api/numbers/taste", {}, {}, "DELETE");
    setBusy(false);
    setResetting(false);
    if (!res.ok) return setError(t("app.numbers.error_save"));
    setReset(true);
    refreshData();
  };

  if (!data.profile || editing) {
    const blocked = data.profile ? data.nextChangeAt : null;
    return (
      <div data-page className="flex page-narrow flex-col gap-6">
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
    <div data-page className="flex flex-col gap-6">
      <NumbersHome />
      <div className="flex page-narrow flex-col gap-6">
        <About />
        <Disclaimer />
        <div className="flex flex-col gap-3 border-t border-nebula pt-5">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setError(null); setEditing(true); }} className="btn-ghost">{t("app.numbers.edit")}</button>
            {data.taste && !resetting ? <button type="button" onClick={() => { setError(null); setReset(false); setResetting(true); }} className="btn-ghost">{t("app.numbers.taste_reset")}</button> : null}
            {turningOff ? null : <button type="button" onClick={() => setTurningOff(true)} className="btn-ghost border-error/60 text-error">{t("app.numbers.off")}</button>}
          </div>
          {resetting ? (
            <div role="alertdialog" aria-labelledby="nb-reset" className="flex flex-col gap-3 rounded-2xl border border-nebula bg-ink p-4">
              <p id="nb-reset" className="m-0 text-sm leading-relaxed">{t("app.numbers.taste_reset_confirm")}</p>
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => void resetTaste()} className="btn-primary flex-1">{t("app.numbers.taste_reset_yes")}</button>
                <button type="button" onClick={() => setResetting(false)} className="btn-ghost flex-1">{t("app.numbers.cancel")}</button>
              </div>
            </div>
          ) : null}
          {reset ? <p role="status" className="m-0 text-sm text-haze">{t("app.numbers.taste_reset_done")}</p> : null}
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
    </div>
  );
}

function GuestNumbers() {
  const { t } = useSession();
  return (
    <div data-page className="flex page-narrow flex-col gap-6">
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
