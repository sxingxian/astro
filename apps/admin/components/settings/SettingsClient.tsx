"use client";

import { useState, type ReactNode } from "react";
import { FormError } from "../FormError";
import { PageHeader } from "../PageHeader";
import { StepUpDialog } from "../StepUpDialog";
import type { ApiKeys } from "@/lib/api-keys";
import { postJson } from "@/lib/client";

export interface SiteSettings {
  contact_email: string;
  reversal_rate: number;
  guest_daily_cap: number;
  disclaimer_note: string;
  social_links: string[];
  maintenance_mode: boolean;
  season_lny: boolean;
  season_mid_autumn: boolean;
  season_new_year: boolean;
  season_birthday: boolean;
  astro_marseille: boolean;
  guidance_cards: boolean;
  oracle_readings: boolean;
  telegram_partner_on: boolean;
  ziwei_enabled: boolean;
  numbers_enabled: boolean;
}

type SeasonSwitch = "season_lny" | "season_mid_autumn" | "season_new_year" | "season_birthday";
/** Seasonal spreads (Plan 5 Part 4b), in the order Today shows them, with when each opens. */
const SEASONS: { key: SeasonSwitch; kind: string; name: string; when: string }[] = [
  { key: "season_lny", kind: "lny", name: "Lunar New Year", when: "Lunar New Year's Eve to the Lantern Festival" },
  { key: "season_mid_autumn", kind: "mid_autumn", name: "Mid-Autumn", when: "A week before the festival to the day after" },
  { key: "season_new_year", kind: "new_year", name: "New Year's Eve", when: "26 Dec to 7 Jan" },
  { key: "season_birthday", kind: "birthday", name: "Birthday", when: "From each person's birthday, for 7 days" },
];

/** What the form edits: numbers as typed text, the reversal rate in percent, links one per line. */
interface Draft {
  contact_email: string;
  reversal_pct: string;
  guest_daily_cap: string;
  disclaimer_note: string;
  social_links: string;
  maintenance_mode: boolean;
  season_lny: boolean;
  season_mid_autumn: boolean;
  season_new_year: boolean;
  season_birthday: boolean;
  astro_marseille: boolean;
  guidance_cards: boolean;
  oracle_readings: boolean;
  telegram_partner_on: boolean;
  ziwei_enabled: boolean;
  numbers_enabled: boolean;
}

const LABELS: Record<string, string> = {
  contact_email: "Support email",
  reversal_rate: "Reversal rate (%)",
  guest_daily_cap: "Guest draws per day",
  disclaimer_note: "Reading disclaimer",
  social_links: "Social links",
  maintenance_mode: "Maintenance mode",
  season_lny: "Lunar New Year",
  season_mid_autumn: "Mid-Autumn",
  season_new_year: "New Year's Eve",
  season_birthday: "Birthday",
  astro_marseille: "Astro Marseille",
  guidance_cards: "Guidance cards",
  oracle_readings: "Oracle readings",
  telegram_partner_on: "Telegram readings",
  ziwei_enabled: "Zi Wei Dou Shu",
  numbers_enabled: "Numbers",
};

const toDraft = (s: SiteSettings): Draft => ({
  contact_email: s.contact_email,
  reversal_pct: String(Math.round(s.reversal_rate * 100)),
  guest_daily_cap: String(s.guest_daily_cap),
  disclaimer_note: s.disclaimer_note,
  social_links: s.social_links.join("\n"),
  maintenance_mode: s.maintenance_mode,
  season_lny: s.season_lny,
  season_mid_autumn: s.season_mid_autumn,
  season_new_year: s.season_new_year,
  season_birthday: s.season_birthday,
  astro_marseille: s.astro_marseille,
  guidance_cards: s.guidance_cards,
  oracle_readings: s.oracle_readings,
  telegram_partner_on: s.telegram_partner_on,
  ziwei_enabled: s.ziwei_enabled,
  numbers_enabled: s.numbers_enabled,
});

// Text that isn't a number stays text, so the server rejects it by name instead of it silently becoming 0.
const num = (t: string) =>
  t.trim() !== "" && Number.isFinite(Number(t)) ? Number(t) : t;
const fromDraft = (d: Draft) => ({
  contact_email: d.contact_email.trim(),
  reversal_rate:
    typeof num(d.reversal_pct) === "number"
      ? (num(d.reversal_pct) as number) / 100
      : d.reversal_pct,
  guest_daily_cap: num(d.guest_daily_cap),
  disclaimer_note: d.disclaimer_note,
  social_links: d.social_links
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean),
  maintenance_mode: d.maintenance_mode,
  season_lny: d.season_lny,
  season_mid_autumn: d.season_mid_autumn,
  season_new_year: d.season_new_year,
  season_birthday: d.season_birthday,
  astro_marseille: d.astro_marseille,
  guidance_cards: d.guidance_cards,
  oracle_readings: d.oracle_readings,
  telegram_partner_on: d.telegram_partner_on,
  ziwei_enabled: d.ziwei_enabled,
  numbers_enabled: d.numbers_enabled,
});

/** A switch's tab can't show because astro-api didn't accept its key: says which secret, and what it must look like. */
function KeyWarning({ secrets }: { secrets: string }) {
  return (
    <p role="status" className="m-0 rounded-xl border border-[#E8A87C]/50 px-3.5 py-2.5 text-sm text-[#E8A87C]">
      The tab can&rsquo;t show yet: astro-api didn&rsquo;t accept {secrets}. A data key must be exactly 64 characters, using only
      0&ndash;9 and a&ndash;f (64 digits is simplest). Replace it in Cloudflare (astro-api &rarr; Settings &rarr; Variables and secrets), then Deploy.
    </p>
  );
}

export function SettingsClient({ initial, nextOpen, marseillePreview, oraclePreview, keys = null }: { initial: SiteSettings; nextOpen: Record<string, string>; marseillePreview: ReactNode; oraclePreview?: ReactNode; keys?: ApiKeys }) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(() => toDraft(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setNotice(null);
    setDraft((d) => ({ ...d, [k]: v }));
  };

  async function send(code?: string): Promise<string | null> {
    const values = fromDraft(draft);
    const changed = Object.fromEntries(
      Object.entries(values).filter(
        ([k, v]) =>
          JSON.stringify(v) !== JSON.stringify(saved[k as keyof SiteSettings]),
      ),
    );
    if (Object.keys(changed).length === 0) {
      setNotice("Nothing to save.");
      return null;
    }
    const res = await postJson<{ fields?: string[] }>("/api/settings", {
      values: changed,
      code,
    });
    if (!res.ok) {
      if (res.data.error === "invalid_input" && res.data.fields?.length) {
        setError(
          `Check ${res.data.fields.map((f) => LABELS[f] ?? f).join(", ")}.`,
        );
        return null;
      }
      return res.data.error ?? "server_error";
    }
    setSaved({ ...saved, ...(changed as Partial<SiteSettings>) });
    setNotice("Saved.");
    setAsking(false);
    return null;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (
      (draft.maintenance_mode && !saved.maintenance_mode) ||
      (draft.telegram_partner_on && !saved.telegram_partner_on)
    )
      return setAsking(true);
    setBusy(true);
    const err = await send();
    setBusy(false);
    if (err)
      setError(
        err === "forbidden"
          ? "Your role doesn't allow this."
          : "Something went wrong. Please try again.",
      );
  }

  return (
    <>
      <form onSubmit={save} className="flex flex-col gap-5" noValidate>
        <PageHeader title="Site settings">
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDraft(toDraft(saved));
              setError(null);
              setNotice(null);
            }}
          >
            Discard
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Save changes
          </button>
        </PageHeader>
        <FormError message={error} />
        {notice ? (
          <p role="status" className="m-0 text-sm text-ok">
            {notice}
          </p>
        ) : null}
        <div className="grid gap-5 items-start grid-cols-[repeat(auto-fit,minmax(min(360px,100%),1fr))] max-w-[1140px]">
          <section
            className="panel p-5 flex flex-col gap-3.5"
            aria-labelledby="c-h"
          >
            <h2 id="c-h" className="m-0 text-base font-semibold">
              Contact details
            </h2>
            <label className="field">
              Support email
              <input
                className="input"
                type="email"
                value={draft.contact_email}
                onChange={(e) => set("contact_email", e.target.value)}
                maxLength={254}
              />
            </label>
            <span className="text-xs text-muted">
              Shown on the app&apos;s Help screen.
            </span>
          </section>
          <section
            className="panel p-5 flex flex-col gap-3.5"
            aria-labelledby="r-h"
          >
            <h2 id="r-h" className="m-0 text-base font-semibold">
              Reading rules
            </h2>
            <label className="field">
              Reversal rate (%)
              <input
                className="input"
                inputMode="numeric"
                value={draft.reversal_pct}
                onChange={(e) => set("reversal_pct", e.target.value)}
              />
            </label>
            <label className="field">
              Guest draws per day
              <input
                className="input"
                inputMode="numeric"
                value={draft.guest_daily_cap}
                onChange={(e) => set("guest_daily_cap", e.target.value)}
              />
            </label>
            <span className="text-xs text-muted">
              Reversal rate 0 means no reversed cards. Guest draws are counted
              per network, 1 to 20.
            </span>
          </section>
          <section
            className="panel p-5 flex flex-col gap-3.5"
            aria-labelledby="l-h"
          >
            <h2 id="l-h" className="m-0 text-base font-semibold">
              Legal and disclaimers
            </h2>
            <label className="field">
              Reading disclaimer
              <textarea
                className="input py-2.5 min-h-[96px]"
                rows={3}
                maxLength={500}
                value={draft.disclaimer_note}
                onChange={(e) => set("disclaimer_note", e.target.value)}
              />
            </label>
          </section>
          <section
            className="panel p-5 flex flex-col gap-3.5"
            aria-labelledby="s-h"
          >
            <h2 id="s-h" className="m-0 text-base font-semibold">
              Social links
            </h2>
            <label className="field">
              Social links
              <textarea
                className="input py-2.5 min-h-[96px]"
                rows={4}
                value={draft.social_links}
                onChange={(e) => set("social_links", e.target.value)}
                placeholder="https://instagram.com/…"
              />
            </label>
            <span className="text-xs text-muted">
              One https link per line, up to 6.
            </span>
          </section>
          <section
            className="panel p-5 flex flex-col gap-3.5 border-[rgba(226,109,109,.35)]"
            aria-labelledby="m-h"
          >
            <h2 id="m-h" className="m-0 text-base font-semibold">
              Maintenance mode
            </h2>
            <div className="flex items-center justify-between gap-3 min-h-11">
              <span className="text-sm">Pause the app and show a notice</span>
              <button
                type="button"
                role="switch"
                aria-checked={draft.maintenance_mode}
                aria-label="Maintenance mode"
                onClick={() => set("maintenance_mode", !draft.maintenance_mode)}
                className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.maintenance_mode ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.maintenance_mode ? "translate-x-5 bg-night" : "bg-moon"}`}
                />
              </button>
            </div>
            <span className="text-xs text-muted">
              The landing page stays online. Turning this on asks for your code.
            </span>
          </section>
        </div>
        <section
          className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]"
          aria-labelledby="season-h"
        >
          <h2 id="season-h" className="m-0 text-base font-semibold">
            Seasonal spreads
          </h2>
          <p className="m-0 text-sm text-muted">
            Free for accounts, once per season, in each person&apos;s own time
            zone. Turning one off hides it at once; readings already drawn stay
            in Journals.
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="py-2 font-medium">Spread</th>
                <th scope="col" className="py-2 font-medium">Next open</th>
                <th scope="col" className="py-2 font-medium text-right">On</th>
              </tr>
            </thead>
            <tbody>
              {SEASONS.map((s) => (
                <tr key={s.key} className="border-t border-accent/10">
                  <td className="py-3 pr-3">
                    {s.name}
                    <span className="block text-xs text-muted">{s.when}</span>
                  </td>
                  <td className="py-3 pr-3 text-haze">{nextOpen[s.kind]}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draft[s.key]}
                      aria-label={`${s.name} spread`}
                      onClick={() => set(s.key, !draft[s.key])}
                      className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft[s.key] ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
                    >
                      <span
                        className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft[s.key] ? "translate-x-5 bg-night" : "bg-moon"}`}
                      />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-xs text-muted">
            Lunar New Year and Mid-Autumn dates come from a checked table to
            2035.
          </span>
        </section>
        <section
          className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]"
          aria-labelledby="marseille-h"
        >
          <h2 id="marseille-h" className="m-0 text-base font-semibold">
            Astro Marseille
          </h2>
          <p className="m-0 text-sm text-muted">
            A second deck for accounts: the 78 cards with the traditional
            Marseille numbers and titles, plus La Foundre and Le Consultant,
            80 in all. People choose it in their own settings, and a change
            counts from their next draw. Guests always draw the Astro deck.
            Turning this off puts everyone back on the Astro deck at once; each
            person&apos;s choice is kept for when it&apos;s back on.
          </p>
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="marseille-switch" className="text-sm">Offer Astro Marseille</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.astro_marseille}
              aria-labelledby="marseille-switch"
              onClick={() => set("astro_marseille", !draft.astro_marseille)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.astro_marseille ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.astro_marseille ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
          {marseillePreview}
        </section>
        <section className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]" aria-labelledby="guidance-h">
          <h2 id="guidance-h" className="m-0 text-base font-semibold">Guidance cards</h2>
          <p className="m-0 text-sm text-muted">
            One Astro Oracle card beside the tarot. People with an account choose Theme, Advice or None on Today.
            Turning this off stops new guidance cards from the next draw; readings already started keep theirs, and
            people can still note a card from their own oracle deck on a log. Check the meanings in Card library →
            Astro Oracle before turning it on.
          </p>
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="guidance-switch" className="text-sm">Offer guidance cards</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.guidance_cards}
              aria-labelledby="guidance-switch"
              onClick={() => set("guidance_cards", !draft.guidance_cards)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.guidance_cards ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.guidance_cards ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
          {oraclePreview}
          <p className="m-0 text-sm text-muted">
            Oracle readings on their own: an Oracle card of the day and an Oracle three (Keep · Release · Embrace), once
            a day each, separate from the tarot. People with an account choose Tarot, Oracle or Tarot + Oracle on Today.
            Turning this off stops new oracle readings; readings already started can still be finished and read, and
            people can still log draws from their own oracle deck.
          </p>
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="oracle-switch" className="text-sm">Offer oracle readings</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.oracle_readings}
              aria-labelledby="oracle-switch"
              onClick={() => set("oracle_readings", !draft.oracle_readings)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.oracle_readings ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.oracle_readings ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
        </section>
        <section
          className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]"
          aria-labelledby="telegram-h"
        >
          <h2 id="telegram-h" className="m-0 text-base font-semibold">
            Telegram readings
          </h2>
          <p className="m-0 text-sm text-muted">
            Free readings in the Telegram bots that Metadosi runs. Astro
            shuffles and reveals the cards as in the app, and Metadosi shows
            them in Telegram. Astro never gets anyone&apos;s Telegram name or
            id, only a random id per person, and their readings are kept for
            30 days. Turning this on asks for your code; turning it off stops
            new Telegram readings at once.
          </p>
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="telegram-switch" className="text-sm">Allow Telegram readings</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.telegram_partner_on}
              aria-labelledby="telegram-switch"
              onClick={() => set("telegram_partner_on", !draft.telegram_partner_on)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.telegram_partner_on ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.telegram_partner_on ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
        </section>
        <section className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]" aria-labelledby="ziwei-h">
          <h2 id="ziwei-h" className="m-0 text-base font-semibold">Zi Wei Dou Shu</h2>
          <p className="m-0 text-sm text-muted">
            Shows the Chart tab: people enter their birth details, see their chart (accounts) and a free monthly
            reading (everyone). Needs the ZIWEI_DATA_KEY secret on astro-api; without it the tab stays hidden.
            Turning this off hides the tab; saved charts stay, and people can still delete theirs.
          </p>
          {keys && !keys.ziwei ? <KeyWarning secrets="ZIWEI_DATA_KEY" /> : null}
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="ziwei-switch" className="text-sm">Show the Chart tab</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.ziwei_enabled}
              aria-labelledby="ziwei-switch"
              onClick={() => set("ziwei_enabled", !draft.ziwei_enabled)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.ziwei_enabled ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.ziwei_enabled ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
        </section>
        <section className="panel p-5 flex flex-col gap-3.5 max-w-[1140px]" aria-labelledby="numbers-h">
          <h2 id="numbers-h" className="m-0 text-base font-semibold">Numbers</h2>
          <p className="m-0 text-sm text-muted">
            Shows the Numbers tab: signed-in people enter their date of birth and see a free number of the day
            (numerology and feng shui). Every number has the same chance in any draw; the app says so on every Numbers
            screen. Needs the NUMBERS_DATA_KEY and NUMBERS_SEED_KEY secrets on astro-api; without them the tab stays
            hidden. Turning this off hides the tab; saved details stay, and people can still turn theirs off.
          </p>
          {keys && !keys.numbers ? <KeyWarning secrets="NUMBERS_DATA_KEY (or NUMBERS_SEED_KEY: 32 to 256 characters)" /> : null}
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span id="numbers-switch" className="text-sm">Show the Numbers tab</span>
            <button
              type="button"
              role="switch"
              aria-checked={draft.numbers_enabled}
              aria-labelledby="numbers-switch"
              onClick={() => set("numbers_enabled", !draft.numbers_enabled)}
              className={`relative w-11 h-6 rounded-full border transition-colors duration-150 motion-reduce:transition-none ${draft.numbers_enabled ? "bg-accent border-accent" : "bg-transparent border-accent/40"}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-[18px] rounded-full transition-transform duration-150 motion-reduce:transition-none ${draft.numbers_enabled ? "translate-x-5 bg-night" : "bg-moon"}`}
              />
            </button>
          </div>
        </section>
      </form>
      <StepUpDialog
        open={asking}
        description={
          draft.maintenance_mode && !saved.maintenance_mode
            ? "Pause the app for everyone? Enter the code from your authenticator app to continue."
            : "Allow readings in Metadosi's Telegram bots? Enter the code from your authenticator app to continue."
        }
        confirmLabel={draft.maintenance_mode && !saved.maintenance_mode ? "Pause the app" : "Allow Telegram readings"}
        onConfirm={send}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
