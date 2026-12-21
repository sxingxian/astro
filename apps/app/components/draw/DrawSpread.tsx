"use client";

import { SPREAD_POSITIONS, type PositionedSpread } from "@astro/draw";
import { useCallback, useEffect, useState } from "react";
import { FormError } from "../AuthShell";
import { useT } from "../CopyProvider";
import { FanPicker } from "./FanPicker";
import { FingerprintText } from "./FingerprintText";
import { FocusChips } from "./FocusChips";
import { PickerLayout } from "./PickerLayout";
import { pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "@/lib/go";

/**
 * A professional spread's draw (professional reader plan, Part 5, board 8): one card per position from the whole
 * sealed deck, picked in order. Free daily spreads for members; with `paid`, the Celtic Cross for a paid question.
 */
export function DrawSpread({ spread, paid }: { spread: PositionedSpread; paid?: PaidPick }) {
  const t = useT();
  const positions = SPREAD_POSITIONS[spread];
  const limit = positions.length;
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    if (spread === "celtic") return;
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
  const toggle = (i: number) => setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : s.length < limit ? [...s, i] : s));

  async function turn() {
    if (!state || selected.length !== limit) return;
    setBusy(true);
    setError(null);
    const ok = paid ? await pickPaidCards(paid.readingId, "single", selected, paid.pickUrl) : await pickCards(state.sessionId, "single", selected);
    if (ok) return go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : `/reading/${state.sessionId}`, { replace: true }); // the finished draw screen leaves history
    setBusy(false);
    setError(t("app.draw.failed"));
  }

  return (
    <PickerLayout
      eyebrow={paid ? t("app.paid.pick_eyebrow") : t(`app.spreads.${spread}_title`)}
      title={t("app.spreads.pick_title", { count: String(limit) })}
      lede={t("app.spreads.pick_lede")}
      slots={positions.map((p, i) => ({ label: t(`app.spreads.${spread}_${p}` as "app.spreads.sao_situation"), filled: selected[i] !== undefined }))}
      focus={!paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      fan={deck ? <FanPicker size={deck.size} selected={selected} limit={limit} label={t("app.spreads.fan", { count: String(deck.size) })} onToggle={toggle} /> : null}
      footer={
        deck ? (
          <>
            <FormError message={error} />
            <div className="reading-actions reading-actions-start">
              <button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== limit || busy} onClick={() => void turn()}>
                {t("app.spreads.turn")}
              </button>
            </div>
            {deck.fingerprint ? <FingerprintText fingerprint={deck.fingerprint} label={t("app.draw.fingerprint")} /> : null}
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
