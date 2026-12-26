import { useCallback, useEffect, useState } from "react";
import { FocusChips } from "@/components/draw/FocusChips";
import { guidanceDue, guidancePath, pickCards, pickPaidCards, startReading, type PaidPick, type PickedCard, type StartState } from "@/lib/draw/client";
import { go } from "../nav";
import { useSession } from "../session";
import { useHold } from "../Whole";
import { useFaces } from "./faces";
import { Picker, Seal } from "./Picker";

const POSITIONS = ["app.draw.past", "app.draw.present", "app.draw.future"] as const;

/** The three-pair draw: today's free spread, or (with `paid`) a paid question's cards, from its sealed decks. */
export function DrawThree({ paid }: { paid?: PaidPick } = {}) {
  const { t } = useSession();
  const [state, setState] = useState<StartState | null>(paid?.state ?? null);
  // The three themes, once they're all turned and the clarifiers are being chosen.
  const [themes, setThemes] = useState<PickedCard[] | null>(null);
  const [turned, setTurned] = useState<PickedCard[]>([]);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    const out = await startReading("three");
    if (out.kind === "done") return go(`/reading/${out.sessionId}`, { replace: true });
    if (out.kind === "deleted") return go("/today", { replace: true });
    if (out.kind === "sign-up") return go("/sign-up", { replace: true });
    if (out.kind === "error" || out.kind === "needs-check") return setError(out.kind === "error" ? t(out.message) : t("app.draw.sign_in_three"));
    // A Theme guidance card is drawn first (spec 2026-12-09 §6.2).
    if (guidanceDue(out.state, "theme")) return go(guidancePath(out.state.sessionId), { replace: true });
    setState(out.state);
  }, []);
  useEffect(() => { if (!paid) void start(); }, [start, paid]);

  // Nothing shows until we know this is the right screen (see DrawOne).
  useHold(!paid && !state && !error, "main");
  const deckOf = (stage: "majors" | "minors") => state?.decks.find((d) => d.stage === stage) ?? null;
  const save = (stage: "majors" | "minors", places: number[]) => (paid ? pickPaidCards(paid.readingId, stage, places, paid.pickUrl) : pickCards(state!.sessionId, stage, places));
  const majors = deckOf("majors");
  const minors = deckOf("minors");
  // Coming back with the themes chosen: on to the clarifiers.
  const resumed = majors?.picks.length === 3;
  useEffect(() => {
    if (!majors || !resumed) return;
    if (majors.cards?.length === 3) return setThemes(majors.cards);
    void save("majors", majors.picks).then((r) => (Array.isArray(r) ? setThemes(r) : setError(t("app.draw.failed"))));
  }, [resumed]);

  const faces = useFaces(state ? (state.deck ?? "astro") : undefined);
  const stage = themes ? "minors" : "majors";
  const deck = themes ? minors : majors;
  const advice = !paid && state !== null && guidanceDue(state, "advice");
  return (
    <Picker
      key={stage}
      title={t(themes ? "app.draw.minors_title" : "app.draw.majors_title")}
      deckName={t(themes ? "app.draw.minors_label" : state?.deck === "astro_marseille" ? "app.deck.am.trumps_label" : "app.draw.majors_label")}
      back={paid ? undefined : { href: "/today", label: t("app.draw.back_today") }}
      deck={resumed && !themes ? null : deck}
      labels={POSITIONS.map((p) => t(p))}
      beside={themes && faces ? themes.map((c) => faces.face(c)) : themes ? POSITIONS.map(() => null) : undefined}
      fanLabel={t(themes ? "app.draw.fan_minor" : "app.draw.fan_major", { count: String(deck?.size ?? 0) })}
      faces={faces}
      pick={async (places) => {
        const r = await save(stage, places);
        if (!themes && Array.isArray(r)) setTurned(r);
        return r;
      }}
      focus={!paid && state && !themes ? <FocusChips sessionId={state.sessionId} initial={state.focus ?? null} /> : undefined}
      shuffling={error ? t("app.draw.three_meta") : undefined}
      error={error}
      next={
        themes
          ? {
              label: t(paid ? "app.draw.next_paid" : advice ? "app.guidance.draw_now" : "app.draw.open_reading"),
              go: () => go(paid ? (paid.doneUrl ?? `/ask/${paid.readingId}`) : advice ? guidancePath(state!.sessionId) : `/reading/${state!.sessionId}`, { replace: true })
            }
          : { label: t("app.draw.next_clarifiers"), go: () => setThemes(turned.length === 3 ? turned : (majors?.cards ?? null)) }
      }
      small={
        <>
          <Seal fingerprint={majors?.fingerprint} label={t("app.draw.majors_fingerprint")} />
          <Seal fingerprint={minors?.fingerprint} label={t("app.draw.minors_fingerprint")} />
          <p className="m-0">{t("app.draw.three_note")}</p>
          {paid ? null : <p className="m-0">{t("app.focus.note")}</p>}
        </>
      }
    />
  );
}
