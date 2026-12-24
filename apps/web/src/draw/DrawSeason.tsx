import { useCallback, useEffect, useState } from "react";
import { postJson } from "@/lib/client";
import { guidanceDue, guidancePath, pickCards, type StartState } from "@/lib/draw/client";
import { kindOf, positionName, positionsOf, seasonName } from "@/lib/season";
import { go } from "../nav";
import { useSession } from "../session";
import { useHold } from "../Whole";
import { useFaces } from "./faces";
import { Picker, Seal } from "./Picker";

/** A seasonal spread (Plan 5 Part 4b): one sealed deck (78, or Astro Marseille's 80), a card per position. */
export function DrawSeason({ seasonKey }: { seasonKey: string }) {
  const { t } = useSession();
  const kind = kindOf(seasonKey);
  const positions = positionsOf(kind);
  const [state, setState] = useState<StartState | null>(null);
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

  // Nothing shows until we know this is the right screen (see DrawOne).
  useHold(!state && !error, "main");
  const deck = state?.decks[0] ?? null;
  const advice = state !== null && guidanceDue(state, "advice");
  return (
    <Picker
      title={t("app.season.pick_title", { count: String(positions.length) })}
      note={seasonName(kind, t)}
      back={{ href: "/today", label: t("app.draw.back_today") }}
      deck={deck}
      labels={positions.map((p) => positionName(p, t))}
      fanLabel={t("app.season.fan", { count: String(deck?.size ?? 0) })}
      faces={useFaces(state ? (state.deck ?? "astro") : undefined)}
      pick={(places) => pickCards(state!.sessionId, "single", places)}
      shuffling={error ? seasonName(kind, t) : undefined}
      error={error}
      next={{ label: t(advice ? "app.guidance.draw_now" : "app.draw.open_reading"), go: () => go(advice ? guidancePath(state!.sessionId) : `/season/${state!.sessionId}`, { replace: true }) }}
      small={
        <>
          <Seal fingerprint={deck?.fingerprint} label={t("app.draw.fingerprint")} />
          <p className="m-0">{t(state?.deck === "astro_marseille" ? "app.deck.am.season_note" : "app.season.pick_note")}</p>
        </>
      }
    />
  );
}
