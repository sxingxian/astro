import { useCallback, useEffect, useState } from "react";
import { FocusChips } from "@/components/draw/FocusChips";
import { Turnstile } from "@/components/Turnstile";
import { guidanceDue, guidancePath, pickCards, pickPaidCards, startReading, type PaidPick, type StartState } from "@/lib/draw/client";
import { go } from "../nav";
import { useSession } from "../session";
import { useHold } from "../Whole";
import { useFaces } from "./faces";
import { Picker, Seal } from "./Picker";

/** The one-card draw: today's free card, or (with `paid`) the card for a paid question, from its sealed deck. */
export function DrawOne({ mode, siteKey, paid, member = false }: { mode: "on" | "off"; siteKey: string; paid?: PaidPick; member?: boolean }) {
  const { t } = useSession();
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
  const [needsCheck, setNeedsCheck] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  // This draw may already be done, or start with a guidance card: nothing shows until we know it's the right screen.
  useHold(!paid && !state && !needsCheck && !error, "main");
  const deck = state?.decks[0] ?? null;
  // An Advice guidance card is drawn once the tarot is turned.
  const advice = !paid && state !== null && guidanceDue(state, "advice");
  return (
    <Picker
      title={t("app.draw.touch")}
      doneTitle={t("app.draw.here_one")}
      note={paid ? t("app.paid.pick_eyebrow") : undefined}
      back={paid ? undefined : { href: "/today", label: t("app.draw.back_today") }}
      deck={deck}
      labels={[t("app.draw.your_card")]}
      fanLabel={t(state?.deck === "astro_marseille" ? "app.deck.am.fan_one" : "app.draw.fan_one")}
      faces={useFaces(state ? (state.deck ?? "astro") : undefined)}
      pick={(places) => (paid ? pickPaidCards(paid.readingId, "single", places, paid.pickUrl) : pickCards(state!.sessionId, "single", places))}
      focus={member && !paid && state ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      check={needsCheck ? <><p className="mb-3 mt-0 text-sm text-haze">{t("app.draw.quick_check")}</p><Turnstile mode={mode} siteKey={siteKey} action="draw" onToken={onToken} /></> : undefined}
      shuffling={error ? t("app.draw.one_meta") : t("app.draw.shuffling_title")}
      error={error}
      next={{
        label: t(paid ? "app.draw.next_paid" : advice ? "app.guidance.draw_now" : "app.draw.open_reading"),
        // The finished draw screen leaves history.
        go: () => go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : advice ? guidancePath(state!.sessionId) : `/reading/${state!.sessionId}`, { replace: true })
      }}
      small={
        <>
          <Seal fingerprint={deck?.fingerprint} label={t("app.draw.fingerprint")} />
          {paid ? null : <p className="m-0">{t("app.draw.one_note")}</p>}
          {member && !paid ? <p className="m-0">{t("app.focus.note")}</p> : null}
        </>
      }
    />
  );
}
