import { SPREAD_POSITIONS, type PositionedSpread } from "@astro/draw";
import { useCallback, useEffect, useState } from "react";
import { FocusChips } from "@/components/draw/FocusChips";
import { pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "../nav";
import { useSession } from "../session";
import { useHold } from "../Whole";
import { useFaces } from "./faces";
import { Picker, Seal } from "./Picker";

/**
 * A professional spread's draw (professional reader plan, Part 5, board 8): one card per position from the whole
 * sealed deck, picked in order. Free daily spreads for members; with `paid`, the Celtic Cross for a paid question.
 */
export function DrawSpread({ spread, paid }: { spread: PositionedSpread; paid?: PaidPick }) {
  const { t } = useSession();
  const positions = SPREAD_POSITIONS[spread];
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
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

  // Nothing shows until we know this is the right screen (see DrawOne).
  useHold(!paid && !state && !error, "main");
  const deck = state?.decks[0] ?? null;
  return (
    <Picker
      title={t("app.spreads.pick_title", { count: String(positions.length) })}
      note={paid ? t("app.paid.pick_eyebrow") : t(`app.spreads.${spread}_title`)}
      back={paid ? undefined : { href: "/today", label: t("app.draw.back_today") }}
      deck={deck}
      labels={positions.map((p) => t(`app.spreads.${spread}_${p}` as "app.spreads.sao_situation"))}
      fanLabel={t("app.spreads.fan", { count: String(deck?.size ?? 0) })}
      faces={useFaces(state ? (state.deck ?? "astro") : undefined)}
      pick={(places) => (paid ? pickPaidCards(paid.readingId, "single", places, paid.pickUrl) : pickCards(state!.sessionId, "single", places))}
      focus={!paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      error={error}
      next={{ label: t(paid ? "app.draw.next_paid" : "app.draw.open_reading"), go: () => go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : `/reading/${state!.sessionId}`, { replace: true }) }}
      small={
        <>
          <Seal fingerprint={deck?.fingerprint} label={t("app.draw.fingerprint")} />
          {paid ? null : <p className="m-0">{t("app.focus.note")}</p>}
        </>
      }
    />
  );
}
