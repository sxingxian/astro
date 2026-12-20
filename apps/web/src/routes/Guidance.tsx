import type { Reading } from "@astro/app-core/draw/service";
import { guidanceSlot, pickGuidanceCard } from "@/lib/draw/client";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { GuidanceDraw } from "../guidance/GuidanceDraw";
import { go } from "../nav";
import { useSession, useTitle } from "../session";

/**
 * Where a reading goes after its guidance card (spec 2026-12-09 §6.2): a Theme card leads to the tarot draw, an Advice
 * card to the reading. Always derived from the reading itself, never from the address.
 */
export function afterGuidance(r: Pick<Reading, "sessionId" | "kind" | "spread" | "season" | "status" | "guidance">): string {
  const id = encodeURIComponent(r.sessionId);
  if (r.kind === "own") return `/own/${id}`;
  const theme = r.guidance?.role === "theme" && r.status !== "complete";
  if (r.kind === "season") return theme && r.season ? `/season/draw/${encodeURIComponent(r.season)}` : `/season/${id}`;
  if (theme) return r.spread === "three" ? "/draw/three" : "/draw/one";
  return `/reading/${id}`;
}

/**
 * Drawing a reading's sealed guidance card (board G2): the 52 Astro Oracle backs, then the card turns. Both (spec
 * 2026-12-20 §6): the Theme card first, then after the tarot the Advice card from the same backs, the Theme card's
 * place dimmed.
 */
export default function GuidancePage() {
  const { id = "" } = useParams();
  const { t } = useSession();
  useTitle(t("app.guidance.draw_meta"));
  const { data: reading, error } = useData<Reading>(`/api/draw/${encodeURIComponent(id)}`);
  if (error) return <Failed error={error} />;
  if (!reading) return <Loading />;
  const both = reading.guidance;
  const g = guidanceSlot(both);
  // Nothing to draw here (no sealed card, or an Advice card before its tarot): carry on to the right screen.
  if (!g || g.source !== "sealed" || (g.role === "advice" && reading.status !== "complete" && reading.kind !== "own")) {
    go(afterGuidance(reading), { replace: true });
    return <Loading />;
  }
  const next = afterGuidance({ ...reading, guidance: { ...g, picked: true } });
  const label = t(next.startsWith("/draw") || next.startsWith("/season/draw") ? "app.guidance.next_tarot" : "app.guidance.to_reading");
  const taken = both?.then && both.picked && both.card ? [both.card.position] : undefined;
  return <GuidanceDraw g={g} taken={taken} back="/today" lede={t(taken ? "app.guidance.lede_both_advice" : g.role === "theme" ? "app.guidance.lede_theme" : "app.guidance.lede_advice")} pick={(p) => pickGuidanceCard(id, p)} next={{ href: next, label }} />;
}
