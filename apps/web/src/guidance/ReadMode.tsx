import { postJson } from "@/lib/client";
import { useState } from "react";
import type { T } from "../session";

export type ReadMode = "tarot" | "oracle" | "both";

/**
 * The way to read (spec 2026-12-20 §4, board W1): Tarot · Oracle · Tarot + Oracle as one glass switch, saved on each
 * tap and kept for next time. Only the ways the owner offers are shown. Tarot + Oracle comes back with the person's
 * guidance role, for the row below it.
 */
export function ReadModeSwitch({ t, modes, initial, onChange }: { t: T; modes: ReadMode[]; initial: ReadMode; onChange: (mode: ReadMode, role?: "theme" | "advice" | "both") => void }) {
  const [mode, setMode] = useState<ReadMode>(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function pick(next: ReadMode) {
    if (next === mode || busy) return;
    const before = mode;
    setMode(next); // shown at once; put back if the save fails
    setBusy(true);
    setFailed(false);
    const res = await postJson<{ role?: "theme" | "advice" | "both" }>("/api/account/read-mode", { mode: next }, {}, "PUT");
    setBusy(false);
    if (!res.ok) {
      setMode(before);
      setFailed(true);
      return;
    }
    onChange(next, res.data.role);
  }

  return (
    <div className="flex flex-col gap-2">
      <ReadModeRow t={t} modes={modes} mode={mode} onPick={(m) => void pick(m)} />
      {failed ? <p role="alert" className="m-0 text-sm text-error">{t("app.read.save_failed")}</p> : null}
    </div>
  );
}

/** The switch itself, shared by Today (saved on each tap) and Ask (kept with the request until it's paid for). */
export function ReadModeRow({ t, modes, mode, onPick }: { t: T; modes: ReadMode[]; mode: ReadMode; onPick: (mode: ReadMode) => void }) {
  return (
    <div role="radiogroup" aria-label={t("app.read.label")} data-testid="read-mode" className="glass grid gap-0.5 rounded-full p-[3px]" style={{ gridTemplateColumns: modes.map((m) => (m === "both" ? "1.35fr" : "1fr")).join(" ") }}>
      {modes.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={m === mode} onClick={() => onPick(m)} className={`min-h-11 rounded-full border-0 px-1.5 text-sm font-medium text-moon ${m === mode ? "glass-lens" : "bg-transparent"}`}>
          {t(`app.read.${m}`)}
        </button>
      ))}
    </div>
  );
}
