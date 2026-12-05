"use client";

import type { Locale } from "@astro/copy";
import { useState } from "react";
import { useLocale, useT } from "@/components/CopyProvider";
import { postJson } from "@/lib/client";

// Each language is named in itself, so anyone can find theirs whichever language the page is in.
const NAMES: Record<Locale, string> = { en: "English", zh: "中文" };
const LANGS: Record<Locale, string> = { en: "en", zh: "zh-Hans" };

/**
 * English / 中文. Saves the choice (on the account, and in this browser) and reloads the page, so every screen,
 * date and card shows in the new language at once.
 */
export function LanguageSwitch({ note = false, row = false }: { note?: boolean; row?: boolean }) {
  const t = useT();
  const current = useLocale();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const choose = async (locale: Locale) => {
    if (locale === current || busy) return;
    setBusy(true);
    setFailed(false);
    const res = await postJson("/api/locale", { locale }, {}, "PUT");
    if (res.ok) return window.location.reload();
    setBusy(false);
    setFailed(true);
  };
  const status = (
    <>
      {busy ? <p role="status" className="m-0 text-sm text-haze">{t("app.language.saving")}</p> : null}
      {failed ? <p role="alert" className="error-text m-0">{t("app.language.failed")}</p> : null}
    </>
  );
  // A settings row: the choice as a small two-way switch on the right.
  if (row)
    return (
      <div role="group" aria-label={t("app.language.label")} className="flex flex-col items-end gap-1">
        <span className="flex rounded-full border border-accent/25 p-0.5 text-sm">
          {(["en", "zh"] as const).map((l) => (
            <button key={l} type="button" lang={LANGS[l]} aria-pressed={l === current} disabled={busy} onClick={() => void choose(l)} className={`min-h-9 rounded-full px-3 ${l === current ? "bg-accent font-semibold text-night" : "text-haze"}`}>
              {NAMES[l]}
            </button>
          ))}
        </span>
        {status}
      </div>
    );
  return (
    <div className="flex flex-col gap-2">
      <div role="group" aria-label={t("app.language.label")} className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
        <span className="mr-2 text-haze">{t("app.language.label")}</span>
        {(["en", "zh"] as const).map((l, i) => (
          <span key={l} className="flex items-center gap-1">
            {i > 0 ? <span aria-hidden="true" className="text-muted">/</span> : null}
            <button type="button" lang={LANGS[l]} aria-pressed={l === current} disabled={busy} onClick={() => void choose(l)} className={`min-h-11 rounded-full px-2.5 ${l === current ? "font-semibold text-accent" : "text-moon underline-offset-4 hover:underline"}`}>
              {NAMES[l]}
            </button>
          </span>
        ))}
      </div>
      {note ? <p className="m-0 text-sm text-muted">{t("app.language.note")}</p> : null}
      {busy ? <p role="status" className="m-0 text-sm text-haze">{t("app.language.saving")}</p> : null}
      {failed ? <p role="alert" className="error-text m-0">{t("app.language.failed")}</p> : null}
    </div>
  );
}
