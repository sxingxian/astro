import { useCallback, useEffect, useState } from "react";
import { FocusChips } from "@/components/draw/FocusChips";
import { pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "../nav";
import { useSession } from "../session";
import { useHold } from "../Whole";
import { useFaces } from "./faces";
import { Picker, Seal } from "./Picker";

const POSITIONS = ["app.oracle.keep", "app.oracle.release", "app.oracle.embrace"] as const;

/**
 * An oracle reading's draw (spec 2026-12-20 §5.2, boards W2–W3): the 52 Astro Oracle backs, one card of the day or
 * Oracle three picked in order (Keep, Release, Embrace). Same fan, rules and seal as the tarot draws. With `paid`, the
 * cards of a paid Oracle reading (spec 2026-12-20 §7), from its own sealed deck.
 */
export function DrawOracle({ spread, paid }: { spread: "oracle_one" | "oracle_three"; paid?: PaidPick }) {
  const { t } = useSession();
  const three = spread === "oracle_three";
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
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

  // Nothing shows until we know this is the right screen (see DrawOne).
  useHold(!paid && !state && !error, "main");
  const deck = state?.decks[0] ?? null;
  return (
    <Picker
      title={t(three ? "app.oracle.pick_three" : "app.oracle.pick_one")}
      doneTitle={three ? undefined : t("app.draw.here_one")}
      note={paid ? t("app.paid.pick_eyebrow") : three ? undefined : t("app.oracle.lede_one")}
      back={paid ? undefined : { href: "/today", label: t("app.draw.back_today") }}
      deck={deck}
      labels={three ? POSITIONS.map((p) => t(p)) : [t("app.draw.your_card")]}
      fanLabel={t("app.oracle.fan", { count: String(deck?.size ?? 0) })}
      oracle
      faces={useFaces("oracle")}
      pick={(places) => (paid ? pickPaidCards(paid.readingId, "oracle", places) : pickCards(state!.sessionId, "oracle", places))}
      focus={!paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      shuffling={error ? t(three ? "app.oracle.three_meta" : "app.oracle.one_meta") : undefined}
      error={error}
      next={{ label: t(paid ? "app.draw.next_paid" : "app.draw.open_reading"), go: () => go(paid ? `/ask/${paid.readingId}` : `/reading/${state!.sessionId}`, { replace: true }) }}
      small={
        <>
          <Seal fingerprint={deck?.fingerprint} label={t("app.oracle.fingerprint")} />
          {paid ? null : <p className="m-0">{t("app.oracle.note")}</p>}
          {paid ? null : <p className="m-0">{t("app.focus.note")}</p>}
        </>
      }
    />
  );
}
