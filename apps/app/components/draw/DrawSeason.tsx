"use client";

import { useCallback, useEffect, useState } from "react";
import { FormError } from "../AuthShell";
import { FanPicker } from "./FanPicker";
import { PickerLayout } from "./PickerLayout";
import { useLocale, useT } from "../CopyProvider";
import { FingerprintText } from "./FingerprintText";
import { guidanceDue, guidancePath, pickCards, type StartState } from "@/lib/draw/client";
import { postJson } from "@/lib/client";
import { kindOf, positionName, positionsOf, seasonName } from "@/lib/season";
import { go } from "@/lib/go";

/** A seasonal spread (Plan 5 Part 4b): one sealed deck (78, or Astro Marseille's 80), a card per position, picked in one step. */
export function DrawSeason({ seasonKey }: { seasonKey: string }) {
  const t = useT();
  const locale = useLocale();
  const kind = kindOf(seasonKey);
  const positions = positionsOf(kind);
  const [state, setState] = useState<StartState | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    const res = await postJson<StartState & { sessionId?: string; error?: string }>("/api/season/start", { key: seasonKey });
    if (res.ok) {
      if (res.data.status === "complete") return go(`/season/${res.data.sessionId}`, { replace: true });
      if (guidanceDue(res.data, "theme")) return go(guidancePath(res.data.sessionId), { replace: true });
      return setState(res.data);
    }
    if (res.status === 401) return go("/sign-up", { replace: true });
    if (res.status === 409 && res.data.sessionId) return go(`/season/${res.data.sessionId}`, { replace: true });
    setError(t(res.status === 409 ? "app.season.closed" : "app.draw.shuffle_failed"));
  }, [seasonKey]);
  useEffect(() => void start(), [start]);

  const deck = state?.decks[0];
  const count = positions.length;
  const toggle = (i: number) => setSelected((s) => (s.includes(i) ? s.filter((x) => x !== i) : s.length < count ? [...s, i] : s));

  async function turn() {
    if (!state || selected.length !== count) return;
    setBusy(true);
    setError(null);
    const ok = await pickCards(state.sessionId, "single", selected);
    setBusy(false);
    if (!ok) return setError(t("app.draw.failed"));
    if (guidanceDue(state, "advice")) return go(guidancePath(state.sessionId), { replace: true });
    go(`/season/${state.sessionId}`, { replace: true }); // the finished draw screen leaves history
  }

  return (
    <PickerLayout
      eyebrow={seasonName(kind, t)}
      title={t("app.season.pick_title", { count: String(count) })}
      lede={t("app.season.pick_lede", { positions: positions.map((p) => positionName(p, t)).join(locale === "zh" ? "、" : " · ") })}
      slots={positions.map((p, i) => ({ label: positionName(p, t), filled: selected[i] !== undefined }))}
      fan={deck ? <FanPicker size={deck.size} selected={selected} limit={count} label={t("app.season.fan", { count: String(deck.size) })} onToggle={toggle} /> : null}
      footer={
        deck ? (
          <>
            <FormError message={error} />
            <div className="reading-actions reading-actions-start"><button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== count || busy} onClick={() => void turn()}>{t("app.season.turn")}</button></div>
            <FingerprintText fingerprint={deck.fingerprint} label={t("app.draw.fingerprint")} />
            <p className="m-0 text-xs text-muted">{t(state?.deck === "astro_marseille" ? "app.deck.am.season_note" : "app.season.pick_note")}</p>
          </>
        ) : (
          <>
            <FormError message={error} />
            {error ? <a className="btn-ghost self-start" href="/today">{t("app.draw.back_today")}</a> : <p className="m-0 text-haze">{t("app.draw.shuffling")}</p>}
          </>
        )
      }
    />
  );
}
