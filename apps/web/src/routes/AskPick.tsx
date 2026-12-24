import { DrawSpread } from "../draw/DrawSpread";
import type { PaidView } from "@astro/app-core/paid/checkout";
import { DrawOne } from "../draw/DrawOne";
import { DrawThree } from "../draw/DrawThree";
import { DrawOracle } from "../draw/DrawOracle";
import { postJson } from "@/lib/client";
import { guidanceSlot } from "@/lib/draw/client";
import { go } from "@/lib/go";
import { useEffect } from "react";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { GuidanceDraw } from "../guidance/GuidanceDraw";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

/** Which part of a paid reading the person draws now (spec 2026-12-09 §6.4): the guidance card, the tarot, or nothing. */
export function paidStage(v: Pick<PaidView, "status" | "kind" | "pickedBy" | "reading" | "guidance">): "guidance" | "tarot" | null {
  if (v.status !== "picking") return null;
  const slot = guidanceSlot(v.guidance);
  const g = slot?.source === "sealed" && !slot.picked ? slot : null;
  const tarotDone = v.reading?.status === "complete";
  const readerPicks = v.kind === "reader" && v.pickedBy === "reader";
  // An AI Theme card comes first; a reader's card comes straight after paying when the reader picks the tarot, else
  // last. A reader's two cards (Both) both come at that point; an AI's Both: Theme first, Advice after the tarot.
  const first = v.guidance?.then ? v.kind === "ai" && !v.guidance.picked : v.kind === "ai" && g?.role === "theme";
  if (g && (readerPicks || tarotDone || first)) return "guidance";
  return v.reading && !tarotDone ? "tarot" : null;
}

/** Picking a paid question's cards from its sealed decks, with the same fans as the daily draws. */
export default function AskPickPage() {
  const { t, config } = useSession();
  useTitle(t("app.paid.meta"));
  const { id = "" } = useParams();
  const { data, error } = useData<PaidView>(`/api/ask/${encodeURIComponent(id)}`);
  const stage = data ? paidStage(data) : null;
  useEffect(() => {
    if (data && !stage) go(`/ask/${data.id}`, { replace: true });
  }, [data, stage]);
  if (error) return <Failed error={error} />;
  if (!data || !stage) return <Loading />;
  const back = `/ask/${encodeURIComponent(data.id)}`;

  if (stage === "guidance") {
    const both = data.guidance!;
    const g = guidanceSlot(both)!;
    const taken = both.then && both.picked && both.card ? [both.card.position] : undefined;
    const isReader = data.kind === "reader";
    const readerPicks = isReader && data.pickedBy === "reader";
    // Back to the request either way: it sends the person on to their tarot (after an AI Theme card) or shows it moving on.
    const toTarot = !isReader && g.role === "theme" && data.reading?.status !== "complete";
    // Both: the Advice card follows straight on when nothing else comes between.
    const adviceNext = Boolean(both.then) && g === both && !toTarot;
    const lede = taken ? t("app.guidance.lede_both_advice") : readerPicks ? t("app.guidance.paid_lede_reader_picks") : isReader ? t("app.guidance.paid_lede_reader") : t(g.role === "theme" ? "app.guidance.lede_theme" : "app.guidance.lede_advice");
    return (
      <GuidanceDraw
        g={g}
        taken={taken}
        back={back}
        lede={lede}
        aside={readerPicks ? <p className="m-0 text-xs text-haze">{t("app.guidance.paid_later")}</p> : undefined}
        pick={async (position) => {
          const res = await postJson<{ card: { id: string } }>(`/api/ask/${encodeURIComponent(data.id)}/guidance`, { position });
          return res.ok ? res.data.card : null;
        }}
        next={{ href: back, label: t(toTarot ? "app.guidance.next_tarot" : adviceNext ? "app.guidance.next_advice" : isReader ? "app.guidance.paid_to_request" : "app.guidance.to_reading") }}
      />
    );
  }

  const reading = data.reading!;
  const paid = { readingId: data.id, state: { sessionId: reading.sessionId, status: reading.status, deck: reading.deck, decks: reading.decks } };
  return (
    <>
      <GlassBar back={back} center={t("app.paid.meta")} />
      <div data-page>
      {data.service === "oracle" ? (
        <DrawOracle spread={data.spread === "three" ? "oracle_three" : "oracle_one"} paid={paid} />
      ) : data.spread === "celtic" ? (
        <DrawSpread spread="celtic" paid={paid} />
      ) : data.spread === "one" ? (
        <DrawOne mode={config.turnstileMode} siteKey={config.turnstileSiteKey} paid={paid} />
      ) : (
        <DrawThree paid={paid} />
      )}
      </div>
    </>
  );
}
