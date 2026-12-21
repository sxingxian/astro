"use client";

import { useCallback, useEffect, useState } from "react";
import { FormError } from "../AuthShell";
import { Turnstile } from "../Turnstile";
import { useT } from "../CopyProvider";
import { FingerprintText } from "./FingerprintText";
import { FanPicker } from "./FanPicker";
import { FocusChips } from "./FocusChips";
import { PickerLayout } from "./PickerLayout";
import { guidanceDue, guidancePath, pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "@/lib/go";

/** Board L1's dial under the fan: where the chosen card sits in the deck (the fan says it in words too). */
function PositionDial({ size, at }: { size: number; at?: number }) {
  const ticks = 9;
  return (
    <div aria-hidden="true" className="flex flex-col gap-1 px-6 lg:px-0">
      <div className="relative h-4">
        <span className="absolute inset-x-0 top-1/2 h-px bg-moon/20" />
        {Array.from({ length: ticks }, (_, i) => (
          <span key={i} className="absolute top-1/2 w-px -translate-y-1/2 bg-moon/40" style={{ left: `${(i / (ticks - 1)) * 100}%`, height: i % 2 ? 6 : 10 }} />
        ))}
        {at !== undefined ? <span className="absolute top-0 h-4 w-0.5 -translate-x-1/2 rounded bg-gold" style={{ left: `${(at / Math.max(1, size - 1)) * 100}%` }} /> : null}
      </div>
      <div className="flex justify-between font-mono text-[10px] tracking-[0.08em] text-muted">
        <span>01</span>
        {at !== undefined ? <span className="text-gold">{String(at + 1).padStart(2, "0")}</span> : null}
        <span>{size}</span>
      </div>
    </div>
  );
}

/** The one-card draw: today's free card, or (with `paid`) the card for a paid question, from its sealed deck. */
export function DrawOne({ mode, siteKey, paid, member = false }: { mode: "on" | "off"; siteKey: string; paid?: PaidPick; member?: boolean }) {
  const t = useT();
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const start = useCallback(async (token?: string) => {
    setError(null);
    const out = await startReading("one", token);
    if (out.kind === "done") return go(`/reading/${out.sessionId}`, { replace: true });
    if (out.kind === "deleted") return go("/today", { replace: true });
    if (out.kind === "needs-check") return setNeedsCheck(true);
    if (out.kind === "error") return setError(t(out.message));
    if (out.kind === "ready") {
      // A Theme guidance card is drawn first (spec 2026-12-09 §6.2).
      if (guidanceDue(out.state, "theme")) return go(guidancePath(out.state.sessionId), { replace: true });
      setNeedsCheck(false);
      setState(out.state);
    }
  }, []);

  useEffect(() => { if (!paid) void start(); }, [start, paid]);
  const onToken = useCallback((t: string) => { if (t) void start(t); }, [start]);

  const deck = state?.decks[0];
  async function turn() {
    if (!state || selected.length !== 1) return;
    setBusy(true);
    const ok = paid ? await pickPaidCards(paid.readingId, "single", selected, paid.pickUrl) : await pickCards(state.sessionId, "single", selected);
    if (ok) {
      // The reading screen opens with the full-screen reveal (board L2) for the card just picked.
      if (!paid) {
        try { sessionStorage.setItem("astro-reveal", JSON.stringify({ id: state.sessionId, n: selected[0]! + 1 })); } catch { /* private mode: no reveal */ }
      }
      // An Advice guidance card is drawn once the tarot is turned.
      if (!paid && guidanceDue(state, "advice")) return go(guidancePath(state.sessionId), { replace: true });
      return go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : `/reading/${state.sessionId}`, { replace: true }); // the finished draw screen leaves history
    }
    setBusy(false);
    setError(t("app.draw.failed"));
  }

  return (
    <PickerLayout
      eyebrow={paid ? t("app.paid.pick_eyebrow") : t("app.draw.one_eyebrow")}
      title={deck ? t("app.draw.shuffled") : t("app.draw.shuffling_title")}
      lede={t("app.draw.touch")}
      slots={[{ label: t("app.draw.your_card"), filled: selected.length === 1 }]}
      compactPhone
      below={deck ? <PositionDial size={deck.size} at={selected[0]} /> : null}
      focus={member && !paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      fan={
        <>
          {needsCheck ? <div className="px-5 lg:px-0"><p className="mb-3 mt-0 text-sm text-haze">{t("app.draw.quick_check")}</p><Turnstile mode={mode} siteKey={siteKey} action="draw" onToken={onToken} /></div> : null}
          {deck ? <FanPicker size={deck.size} selected={selected} limit={1} label={t(state?.deck === "astro_marseille" ? "app.deck.am.fan_one" : "app.draw.fan_one")} onToggle={(i) => setSelected([i])} /> : null}
        </>
      }
      footer={
        deck ? (
          <>
            <p className="m-0 text-sm text-haze" aria-live="polite">{selected.length ? t("app.draw.chosen_one") : t("app.draw.chosen_none")}</p>
            <FormError message={error} />
            <div className="reading-actions reading-actions-start"><button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== 1 || busy} onClick={() => void turn()}>{t("app.draw.turn")}</button></div>
            {/* A reader's first pick seals the deck, so there's no fingerprint to show before it. */}
            {deck.fingerprint ? <FingerprintText fingerprint={deck.fingerprint} label={t("app.draw.fingerprint")} /> : null}
            {paid ? null : <p className="m-0 text-xs text-muted">{t("app.draw.one_note")}</p>}
          </>
        ) : (
          <FormError message={error} />
        )
      }
    />
  );
}
