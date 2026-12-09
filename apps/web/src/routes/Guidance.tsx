import type { Reading } from "@astro/app-core/draw/service";
import { oracleName } from "@astro/cards";
import { FormError } from "@/components/AuthShell";
import { FanPicker } from "@/components/draw/FanPicker";
import { FingerprintText } from "@/components/draw/FingerprintText";
import { FlipCard } from "@/components/draw/FlipCard";
import { PickerLayout } from "@/components/draw/PickerLayout";
import { pickGuidanceCard } from "@/lib/draw/client";
import { useState } from "react";
import { useParams } from "react-router";
import { Failed, Loading, useData } from "../data";
import { guidanceLabel } from "../guidance/GuidanceBlock";
import { go } from "../nav";
import { useOracle } from "../oracle";
import { useSession, useTitle } from "../session";
import { GlassBar } from "../shell/GlassBar";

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

/** Drawing a reading's sealed guidance card (board G2): the 52 Astro Oracle backs, then the card turns. */
export default function GuidancePage() {
  const { id = "" } = useParams();
  const { t } = useSession();
  useTitle(t("app.guidance.draw_meta"));
  const { data: reading, error } = useData<Reading>(`/api/draw/${encodeURIComponent(id)}`);
  const oracle = useOracle(true);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turned, setTurned] = useState<string | null>(null);
  if (error) return <Failed error={error} />;
  if (!reading || !oracle) return <Loading />;
  const g = reading.guidance;
  // Nothing to draw here (no sealed card, or an Advice card before its tarot): carry on to the right screen.
  if (!g || g.source !== "sealed" || (g.role === "advice" && reading.status !== "complete" && reading.kind !== "own")) {
    go(afterGuidance(reading), { replace: true });
    return <Loading />;
  }
  const card = turned ?? g.card?.id ?? null;
  const next = afterGuidance({ ...reading, guidance: { ...g, picked: true } });
  const nextLabel = t(next.startsWith("/draw") || next.startsWith("/season/draw") ? "app.guidance.next_tarot" : "app.guidance.to_reading");

  if (card) {
    const m = oracle.meaning(card);
    return (
      <>
        <GlassBar back="/today" center={t("app.guidance.draw_meta")} />
        <section data-page aria-labelledby="g-h" className="flex flex-col items-center gap-5 pb-28 text-center">
          <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-gold">{guidanceLabel(g, t)}</span>
          <div className="reading-glow flex justify-center py-2">
            <FlipCard width={128} height={216} sparks={turned !== null} landed={turned === null} oracle>
              <oracle.Face id={card} size="md" locale={t.locale} className="!h-full !w-full" />
            </FlipCard>
          </div>
          <h1 id="g-h" className="m-0 font-display text-[32px] font-medium leading-tight">{oracleName(card, t.locale)}</h1>
          <div className="flex flex-wrap justify-center gap-1.5">
            {m.keywords.map((k) => <span key={k} className="rounded-full border border-moon/25 px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.06em] text-haze">{k}</span>)}
          </div>
          <p className="m-0 max-w-[560px] text-left leading-relaxed text-haze">{m.message}</p>
          <p className="m-0 max-w-[560px] text-left leading-relaxed">{g.role === "theme" ? m.asTheme : m.asAdvice}</p>
          <div className="reading-actions reading-actions-start lg:self-center">
            <a href={next} className="glass-tint glass-btn lg:px-10" onClick={(e) => { e.preventDefault(); go(next, { replace: true }); }}>{nextLabel}</a>
          </div>
        </section>
      </>
    );
  }

  async function turn() {
    if (selected.length !== 1) return;
    setBusy(true);
    setFailed(false);
    const out = await pickGuidanceCard(id, selected[0]!);
    setBusy(false);
    if (!out) return setFailed(true);
    setTurned(out.id);
  }

  return (
    <>
      <GlassBar back="/today" center={t("app.guidance.draw_meta")} />
      <div data-page className="-mx-5 flex flex-col gap-4 lg:mx-0">
        <PickerLayout
          eyebrow={guidanceLabel(g, t)}
          title={t("app.guidance.draw_title")}
          lede={t(g.role === "theme" ? "app.guidance.lede_theme" : "app.guidance.lede_advice")}
          slots={[{ label: t("app.guidance.slot"), filled: selected.length === 1 }]}
          compactPhone
          fan={<FanPicker back="oracle" size={g.size} selected={selected} limit={1} label={t("app.guidance.fan")} onToggle={(i) => setSelected([i])} />}
          footer={
            <>
              <FormError message={failed ? t("app.guidance.failed") : null} />
              <div className="reading-actions reading-actions-start">
                <button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== 1 || busy} onClick={() => void turn()}>{t("app.guidance.turn")}</button>
              </div>
              {g.fingerprint ? <FingerprintText fingerprint={g.fingerprint} label={t("app.guidance.fingerprint")} /> : null}
              <p className="m-0 text-xs text-muted">{t("app.guidance.note")}</p>
            </>
          }
        />
      </div>
    </>
  );
}
