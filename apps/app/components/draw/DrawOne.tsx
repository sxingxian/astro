"use client";

import { useCallback, useEffect, useState } from "react";
import { FormError } from "../AuthShell";
import { Turnstile } from "../Turnstile";
import { useT } from "../CopyProvider";
import { FingerprintText } from "./FingerprintText";
import { FanPicker } from "./FanPicker";
import { PickerLayout } from "./PickerLayout";
import { pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "@/lib/go";

/** The one-card draw: today's free card, or (with `paid`) the card for a paid question, from its sealed deck. */
export function DrawOne({ mode, siteKey, paid }: { mode: "on" | "off"; siteKey: string; paid?: PaidPick }) {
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
    if (out.kind === "ready") { setNeedsCheck(false); setState(out.state); }
  }, []);

  useEffect(() => { if (!paid) void start(); }, [start, paid]);
  const onToken = useCallback((t: string) => { if (t) void start(t); }, [start]);

  const deck = state?.decks[0];
  async function turn() {
    if (!state || selected.length !== 1) return;
    setBusy(true);
    const ok = paid ? await pickPaidCards(paid.readingId, "single", selected, paid.pickUrl) : await pickCards(state.sessionId, "single", selected);
    if (ok) return go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : `/reading/${state.sessionId}`, { replace: true }); // the finished draw screen leaves history
    setBusy(false);
    setError(t("app.draw.failed"));
  }

  return (
    <PickerLayout
      eyebrow={paid ? t("app.paid.pick_eyebrow") : t("app.draw.one_eyebrow")}
      title={deck ? t("app.draw.shuffled") : t("app.draw.shuffling_title")}
      lede={t("app.draw.touch")}
      slots={[{ label: t("app.draw.your_card"), filled: selected.length === 1 }]}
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
