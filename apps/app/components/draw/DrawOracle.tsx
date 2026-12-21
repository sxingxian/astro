"use client";

import { useCallback, useEffect, useState } from "react";
import { FormError } from "../AuthShell";
import { useT } from "../CopyProvider";
import { FanPicker } from "./FanPicker";
import { FingerprintText } from "./FingerprintText";
import { FocusChips } from "./FocusChips";
import { PickerLayout } from "./PickerLayout";
import { pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "@/lib/go";

const POSITIONS = ["app.oracle.keep", "app.oracle.release", "app.oracle.embrace"] as const;

/**
 * An oracle reading's draw (spec 2026-12-20 §5.2, boards W2–W3): the 52 Astro Oracle backs, one card of the day or
 * Oracle three picked in order (Keep, Release, Embrace). Same fan, rules and seal as the tarot draws. With `paid`, the
 * cards of a paid Oracle reading (spec 2026-12-20 §7), from its own sealed deck.
 */
export function DrawOracle({ spread, paid }: { spread: "oracle_one" | "oracle_three"; paid?: PaidPick }) {
  const t = useT();
  const three = spread === "oracle_three";
  const limit = three ? 3 : 1;
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    const out = await startReading(spread);
    if (out.kind === "done") return go(`/reading/${out.sessionId}`, { replace: true });
    if (out.kind === "deleted") return go("/today", { replace: true });
    if (out.kind === "sign-up" || out.kind === "needs-check") return go("/sign-up", { replace: true });
    if (out.kind === "error") return setError(t(out.message));
    setState(out.state);
  }, [spread]);
  useEffect(() => {
    if (!paid) void start();
  }, [start, paid]);

  const deck = state?.decks[0];
  const toggle = (i: number) => setSelected((s) => (three ? (s.includes(i) ? s.filter((x) => x !== i) : s.length < 3 ? [...s, i] : s) : [i]));

  async function turn() {
    if (!state || selected.length !== limit) return;
    setBusy(true);
    setError(null);
    const ok = paid ? await pickPaidCards(paid.readingId, "oracle", selected) : await pickCards(state.sessionId, "oracle", selected);
    if (ok) return go(paid ? `/ask/${paid.readingId}` : `/reading/${state.sessionId}`, { replace: true }); // the finished draw screen leaves history
    setBusy(false);
    setError(t("app.draw.failed"));
  }

  return (
    <PickerLayout
      eyebrow={paid ? t("app.paid.pick_eyebrow") : t(three ? "app.oracle.three_eyebrow" : "app.oracle.one_eyebrow")}
      title={t(three ? "app.oracle.pick_three" : "app.oracle.pick_one")}
      lede={t(three ? "app.oracle.lede_three" : "app.oracle.lede_one")}
      focus={!paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      slots={three ? POSITIONS.map((p, i) => ({ label: t(p), filled: selected[i] !== undefined })) : [{ label: t("app.draw.your_card"), filled: selected.length === 1 }]}
      compactPhone={!three}
      fan={deck ? <FanPicker back="oracle" size={deck.size} selected={selected} limit={limit} label={t("app.oracle.fan", { count: String(deck.size) })} onToggle={toggle} /> : null}
      footer={
        deck ? (
          <>
            <FormError message={error} />
            <div className="reading-actions reading-actions-start">
              <button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== limit || busy} onClick={() => void turn()}>
                {t(three ? "app.oracle.turn_three" : "app.oracle.turn")}
              </button>
            </div>
            {deck.fingerprint ? <FingerprintText fingerprint={deck.fingerprint} label={t("app.oracle.fingerprint")} /> : null}
            {paid ? null : <p className="m-0 text-xs text-muted">{t("app.oracle.note")}</p>}
          </>
        ) : (
          <>
            <FormError message={error} />
            {error ? null : <p className="m-0 text-haze">{t("app.draw.shuffling")}</p>}
          </>
        )
      }
    />
  );
}
