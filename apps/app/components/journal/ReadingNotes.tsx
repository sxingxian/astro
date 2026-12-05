"use client";

import { useState } from "react";
import { FormError } from "../AuthShell";
import { useT } from "../CopyProvider";
import { postJson } from "@/lib/client";

export function ReadingNotes({ sessionId, note: initialNote, isPrivate: initialPrivate, onPrivateChange }: { sessionId: string; note: string | null; isPrivate: boolean; onPrivateChange?: (value: boolean) => void }) {
  const t = useT();
  const [note, setNote] = useState(initialNote ?? "");
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPrivate, setPrivate] = useState(initialPrivate);
  const [busy, setBusy] = useState(false);

  return (
    <section aria-labelledby="notes-h" className="panel flex flex-col gap-3 p-5">
      <h2 id="notes-h" className="eyebrow">{t("app.notes.heading")}</h2>
      <form className="flex flex-col gap-3" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        const res = await postJson(`/api/reading/${sessionId}/note`, { body: note });
        setBusy(false);
        if (!res.ok) return setError(res.data.error === "too_long" ? t("app.notes.too_long") : t("app.notes.failed"));
        setSaved(note.trim() ? t("app.notes.saved") : t("app.notes.removed"));
      }}>
        <label htmlFor="note" className="sr-only">{t("app.notes.label")}</label>
        <textarea id="note" rows={4} maxLength={2000} value={note} onChange={(e) => { setNote(e.target.value); setSaved(null); }} placeholder={t("app.notes.placeholder")} className="input min-h-28 resize-y py-3" />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">{note.length} / 2000</span>
          <button type="submit" className="btn-ghost min-h-11 px-5" disabled={busy}>{t("app.notes.save")}</button>
        </div>
        <FormError message={error} />
        {saved ? <p role="status" className="m-0 text-sm text-accent">{saved}</p> : null}
      </form>
      <label className="flex min-h-11 items-center justify-between gap-4 text-sm">
        <span>{t("app.notes.private")}<span className="block text-muted">{t("app.notes.private_sub")}</span></span>
        <input type="checkbox" role="switch" checked={isPrivate} className="size-6 accent-accent" onChange={async (e) => {
          // Flips at once; goes back if the save fails.
          const value = e.target.checked;
          setPrivate(value);
          onPrivateChange?.(value);
          const res = await postJson(`/api/reading/${sessionId}/private`, { value });
          if (res.ok) return;
          setPrivate(!value);
          onPrivateChange?.(!value);
        }} />
      </label>
    </section>
  );
}
