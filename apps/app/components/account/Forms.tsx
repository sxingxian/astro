"use client";

import { useState } from "react";
import { FormError } from "../AuthShell";
import { useLocale, useT } from "../CopyProvider";
import { useNewPassword } from "../NewPassword";
import { localTimeZone, postJson } from "@/lib/client";
import { formatDate, MONTHS } from "@astro/copy/dates";
import { DRAW_DECKS, type DrawDeckId } from "@astro/cards";
import { CardFace } from "@astro/ui";
import { deckFace } from "@/lib/deck";

function useAction() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const msg = await fn();
      if (msg) setNote(msg);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("app.account.went_wrong"));
    }
    setBusy(false);
  };
  return { busy, error, note, run };
}

/** In a popup (`onCancel` given) the form shows at once and Cancel closes the popup. */
export function ChangePassword({ onCancel }: { onCancel?: () => void } = {}) {
  const t = useT();
  const { busy, error, note, run } = useAction();
  const [open, setOpen] = useState(Boolean(onCancel));
  const next = useNewPassword({ label: "app.common.new_password", confirmLabel: "app.common.confirm_new_password", id: "pw-next" });
  if (!open)
    return (
      <div className="flex flex-col gap-2">
        {note ? <p role="status" className="m-0 text-sm text-accent">{note}</p> : null}
        <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>{t("app.account.change_password")}</button>
      </div>
    );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!next.matches()) return;
        const f = new FormData(e.currentTarget);
        const form = e.currentTarget;
        void run(async () => {
          const res = await postJson("/api/account/password", { currentPassword: f.get("current"), newPassword: next.password });
          if (!res.ok) throw new Error(res.status === 400 || res.status === 401 ? res.data.message ?? t("app.account.password_rule") : t("app.account.went_wrong"));
          form.reset();
          next.reset();
          setOpen(false);
          return t("app.account.password_changed");
        });
      }}
    >
      <div className="field"><label htmlFor="pw-current">{t("app.account.current_password")}</label><input id="pw-current" name="current" type="password" autoComplete="current-password" required className="input" /></div>
      {next.fields}
      <FormError message={error} />
      {note ? <p role="status" className="m-0 text-sm text-accent">{note}</p> : null}
      <div className="actions">
        <button type="submit" className="btn-primary" disabled={busy}>{t("app.account.save_password")}</button>
        <button type="button" className="btn-ghost" onClick={() => (onCancel ? onCancel() : setOpen(false))}>{t("app.account.cancel")}</button>
      </div>
    </form>
  );
}

export function RevokeSession({ sessionId, device }: { sessionId: string; device: string }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [gone, setGone] = useState(false);
  if (gone) return <span className="text-sm text-muted">{t("app.account.signed_out")}</span>;
  return (
    <span className="flex flex-col items-end gap-1">
      <button type="button" aria-label={t("app.account.sign_out_device", { device })} className="btn-ghost min-h-11 px-4 text-sm" disabled={busy} onClick={() => void run(async () => {
        const res = await postJson("/api/account/sessions/revoke", { sessionId });
        if (!res.ok) throw new Error(t("app.account.sign_out_failed"));
        setGone(true);
      })}>{t("app.account.sign_out")}</button>
      <FormError message={error} />
    </span>
  );
}

export function TimeZoneForm({ current, zones }: { current: string; zones: string[] }) {
  const t = useT();
  const locale = useLocale();
  const { busy, error, note, run } = useAction();
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      const timeZone = String(new FormData(e.currentTarget).get("tz"));
      void run(async () => {
        const res = await postJson<{ nextChange?: string }>("/api/account/time-zone", { timeZone });
        if (res.status === 429) throw new Error(t("app.account.tz_next", { date: formatDate(res.data.nextChange ?? "", localTimeZone(), locale) }));
        if (!res.ok) throw new Error(t("app.account.tz_failed"));
        return t("app.account.saved");
      });
    }}>
      <div className="field">
        <label htmlFor="tz">{t("app.account.tz")}</label>
        <select id="tz" name="tz" defaultValue={current} className="input">{zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}</select>
        <p className="m-0 text-sm text-muted">{t("app.account.tz_hint")}</p>
      </div>
      <FormError message={error} />
      {note ? <p role="status" className="m-0 text-sm text-accent">{note}</p> : null}
      <button type="submit" className="btn-ghost" disabled={busy}>{t("app.account.tz_save")}</button>
    </form>
  );
}

export function CheckInsToggle({ enabled: initial }: { enabled: boolean }) {
  const t = useT();
  const [enabled, setEnabled] = useState(initial);
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>{t("app.account.check_ins")}<span className="block text-sm text-muted">{t("app.account.check_ins_sub")}</span></span>
        <input type="checkbox" role="switch" checked={enabled} disabled={busy} className="size-6 accent-accent" onChange={(e) => {
          const next = e.target.checked;
          void run(async () => {
            const res = await postJson("/api/account/check-ins", { enabled: next });
            if (!res.ok) throw new Error(t("app.account.save_failed"));
            setEnabled(next);
          });
        }} />
      </label>
      <FormError message={error} />
    </div>
  );
}

/** Account → Read with reversed cards (professional reader plan, Part 5): off reads every card upright. */
export function ReversedToggle({ enabled: initial }: { enabled: boolean }) {
  const t = useT();
  const [enabled, setEnabled] = useState(initial);
  const { busy, error, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>{t("app.settings.reversed_title")}<span className="block text-sm text-muted">{t(enabled ? "app.settings.reversed_on" : "app.settings.reversed_off")}</span></span>
        <input type="checkbox" role="switch" checked={enabled} disabled={busy} className="size-6 accent-accent" onChange={(e) => {
          const next = e.target.checked;
          void run(async () => {
            const res = await postJson("/api/account/reversed", { on: next });
            if (!res.ok) throw new Error(t("app.settings.reversed_failed"));
            setEnabled(next);
          });
        }} />
      </label>
      <FormError message={error} />
    </div>
  );
}

/**
 * Account → Your deck (board F1): Astro's deck or Astro Marseille for the person's own draws, each with a sample card
 * (Justice in each deck), from their next draw. Shown only while the owner offers Astro Marseille. `art` is the
 * Marseille drawings: null until they arrive (or if they fail), when the Marseille sample is a plain card.
 */
export function DeckChoice({ current, art, labelledBy }: { current: DrawDeckId; art: Readonly<Record<string, string>> | null; labelledBy: string }) {
  const t = useT();
  const locale = useLocale();
  const [deck, setDeck] = useState(current);
  const { busy, error, note, run } = useAction();
  const name = (d: DrawDeckId) => t(d === "astro" ? "app.deck.astro" : "app.deck.am.name");
  // Chosen at once and put back if the save fails. The radios stay enabled while it saves, so keyboard and screen
  // reader focus stays on the chosen deck; a change made meanwhile is ignored.
  const choose = (next: DrawDeckId) => {
    if (busy) return;
    const was = deck;
    setDeck(next);
    void run(async () => {
      const res = await postJson("/api/account/deck", { deck: next }, {}, "PUT");
      if (!res.ok) {
        setDeck(was);
        throw new Error(t("app.account.save_failed"));
      }
      return t("app.deck.am.saved", { deck: name(next) });
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-labelledby={labelledBy} aria-busy={busy || undefined} className="grid gap-3 sm:grid-cols-2">
        {DRAW_DECKS.map((d) => (
          <label key={d} className={`flex items-center gap-4 rounded-2xl border bg-ink p-3.5 ${deck === d ? "border-accent shadow-[inset_0_0_0_1px_#C3D7FF]" : "border-accent/25"} cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent`}>
            <input type="radio" name="deck" checked={deck === d} onChange={() => choose(d)} className="sr-only" />
            {/* A sample of the deck's faces, scaled from the small card (92 × 150). */}
            <span aria-hidden="true" className="relative block h-[98px] w-[60px] flex-none">
              <span className="absolute left-0 top-0 origin-top-left scale-[0.652]">
                {d === "astro_marseille" && !art ? (
                  <span data-testid="deck-sample-placeholder" className="card-face h-[150px] w-[92px]" />
                ) : (
                  <CardFace locale={locale} id="justice" size="sm" deck={deckFace(t, d, "justice", art ?? undefined)} />
                )}
              </span>
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-display text-xl leading-tight">{name(d)}</span>
              <span className="text-sm text-haze">{t(d === "astro" ? "app.deck.am.astro_detail" : "app.deck.am.marseille_detail")}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="m-0 text-sm leading-relaxed text-muted">{t("app.deck.am.account_note")}</p>
      <FormError message={error} />
      {note ? <p role="status" className="m-0 text-sm text-accent">{note}</p> : null}
    </div>
  );
}

export function SignOutButton() {
  const t = useT();
  return (
    <button type="button" className="btn-ghost" onClick={async () => {
      await postJson("/api/auth/sign-out", {});
      window.location.assign("/sign-in");
    }}>{t("app.account.sign_out")}</button>
  );
}

/** A reader giving up their own role. Their log is locked, not deleted. */
export function GiveUpReader({ onCancel }: { onCancel?: () => void } = {}) {
  const t = useT();
  const [open, setOpen] = useState(Boolean(onCancel));
  const { busy, error, run } = useAction();
  if (!open) return <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>{t("app.account.give_up")}</button>;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.account.give_up_warning")}</p>
      <FormError message={error} />
      <div className="actions">
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void run(async () => {
          const res = await postJson("/api/reader/give-up", {});
          if (!res.ok) throw new Error(t("app.common.went_wrong"));
          window.location.assign("/account");
        })}>{t("app.account.give_up_confirm")}</button>
        <button type="button" className="btn-ghost" onClick={() => (onCancel ? onCancel() : setOpen(false))}>{t("app.account.cancel")}</button>
      </div>
    </div>
  );
}

export function DeleteAccount({ onCancel }: { onCancel?: () => void } = {}) {
  const t = useT();
  const [open, setOpen] = useState(Boolean(onCancel));
  const { busy, error, run } = useAction();
  if (!open) return <button type="button" className="btn-ghost border-error/60 text-error" onClick={() => setOpen(true)}>{t("app.account.delete")}</button>;
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      void run(async () => {
        const res = await postJson("/api/account/delete", { password: f.get("password"), confirm: f.get("confirm") });
        if (!res.ok) throw new Error(res.status === 400 ? t("app.account.delete_rule") : t("app.account.delete_wrong_password"));
        window.location.assign("/sign-up");
      });
    }}>
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.account.delete_warning")}</p>
      <div className="field"><label htmlFor="del-password">{t("app.account.current_password")}</label><input id="del-password" name="password" type="password" autoComplete="current-password" required className="input" /></div>
      <div className="field"><label htmlFor="del-confirm">{t("app.account.delete_confirm")}</label><input id="del-confirm" name="confirm" required pattern="DELETE" className="input" /></div>
      <FormError message={error} />
      <div className="actions">
        <button type="submit" className="btn-primary bg-error" disabled={busy}>{t("app.account.delete_button")}</button>
        <button type="button" className="btn-ghost" onClick={() => (onCancel ? onCancel() : setOpen(false))}>{t("app.account.cancel")}</button>
      </div>
    </form>
  );
}

/** The birthday for the Birthday spread (Plan 5 Part 4b): month and day only; a change needs 300 days since the last. */
export function BirthdayForm({ current }: { current: string | null }) {
  const t = useT();
  const locale = useLocale();
  const { busy, error, note, run } = useAction();
  const [month, day] = (current ?? "-").split("-");
  const monthName = (m: number) => (locale === "zh" ? `${m}月` : MONTHS[m - 1]!); // as formatDate shows months
  const two = (n: number) => String(n).padStart(2, "0");
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const birthday = `${String(f.get("month"))}-${String(f.get("day"))}`;
      void run(async () => {
        const res = await postJson<{ nextChange?: string }>("/api/account/birthday", { birthday });
        if (res.status === 429) throw new Error(t("app.account.birthday_too_soon", { date: formatDate(res.data.nextChange ?? "", localTimeZone(), locale) }));
        if (!res.ok) throw new Error(t("app.account.save_failed"));
        return t("app.account.birthday_saved");
      });
    }}>
      <div className="flex gap-3">
        <div className="field flex-1">
          <label htmlFor="bd-month">{t("app.account.birthday_month")}</label>
          <select id="bd-month" name="month" defaultValue={month || "01"} className="input">{Array.from({ length: 12 }, (_, i) => <option key={i} value={two(i + 1)}>{monthName(i + 1)}</option>)}</select>
        </div>
        <div className="field w-28">
          <label htmlFor="bd-day">{t("app.account.birthday_day")}</label>
          <select id="bd-day" name="day" defaultValue={day || "01"} className="input">{Array.from({ length: 31 }, (_, i) => <option key={i} value={two(i + 1)}>{i + 1}</option>)}</select>
        </div>
      </div>
      <p className="m-0 text-sm text-muted">{t("app.account.birthday_note")}</p>
      <FormError message={error} />
      {note ? <p role="status" className="m-0 text-sm text-accent">{note}</p> : null}
      <button type="submit" className="btn-ghost" disabled={busy}>{t("app.account.birthday_save")}</button>
    </form>
  );
}

/** Superior Niko: a code to type there, shown once, or the end of the link (routes/niko.ts). */
export function NikoLink({ linked, onChange }: { linked: boolean; onChange: () => void }) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [code, setCode] = useState<string | null>(null);
  const send = (path: string, then: (code?: string) => void) =>
    void run(async () => {
      const res = await postJson<{ code?: string }>(path, {});
      if (!res.ok) throw new Error(t("app.account.went_wrong"));
      then(res.data.code);
    });
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm leading-relaxed text-haze">{t("app.account.niko_body")}</p>
      {code ? (
        <div role="status" className="flex flex-col gap-2">
          <p className="m-0 text-center font-display text-3xl tracking-widest text-moon" aria-label={[...code].join(" ")}>{code.slice(0, 4)}-{code.slice(4)}</p>
          <p className="m-0 text-sm text-haze">{t("app.account.niko_code")}</p>
        </div>
      ) : null}
      <FormError message={error} />
      <div className="actions">
        <button type="button" className={linked ? "btn-ghost" : "btn-primary"} disabled={busy} onClick={() => send("/api/account/niko", (c) => setCode(c ?? null))}>{t("app.account.niko_make")}</button>
        {linked ? <button type="button" className="btn-ghost" disabled={busy} onClick={() => send("/api/account/niko/end", () => { setCode(null); onChange(); })}>{t("app.account.niko_end")}</button> : null}
      </div>
    </div>
  );
}
