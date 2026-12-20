import type { GuidanceView } from "@astro/app-core/draw/guidance";
import { oracleName } from "@astro/cards";
import { FormError } from "@/components/AuthShell";
import { FanPicker } from "@/components/draw/FanPicker";
import { FingerprintText } from "@/components/draw/FingerprintText";
import { FlipCard } from "@/components/draw/FlipCard";
import { PickerLayout } from "@/components/draw/PickerLayout";
import { useState, type ReactNode } from "react";
import { Loading } from "../data";
import { go } from "../nav";
import { useOracle } from "../oracle";
import { useSession } from "../session";
import { GlassBar } from "../shell/GlassBar";
import { guidanceLabel } from "./GuidanceBlock";

/**
 * Drawing a sealed guidance card (boards G2 and G6): the 52 Astro Oracle backs, then the card turns. Shared by the
 * daily draws and paid readings, so both look and behave the same; only the words around it and where it leads differ.
 * A card with no role yet (a real reader sets it) shows Astro's message alone.
 */
export function GuidanceDraw({ g, taken, back, lede, aside, pick, next, bar = true }: { g: GuidanceView; /** Both's Theme card place, when drawing its Advice card. */ taken?: number[]; back: string; lede: string; aside?: ReactNode; /** False where the screen's own top bar is already shown (paid readings). */ bar?: boolean; pick: (position: number) => Promise<{ id: string } | null>; next: { href: string; label: string } }) {
  const { t } = useSession();
  const oracle = useOracle(true);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turned, setTurned] = useState<string | null>(null);
  if (!oracle) return <Loading />;
  const card = turned ?? g.card?.id ?? null;

  if (card) {
    const m = oracle.meaning(card);
    return (
      <>
        {bar ? <GlassBar back={back} center={t("app.guidance.draw_meta")} /> : null}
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
          {g.role ? <p className="m-0 max-w-[560px] text-left leading-relaxed">{g.role === "theme" ? m.asTheme : m.asAdvice}</p> : null}
          <div className="reading-actions reading-actions-start lg:self-center">
            <a href={next.href} className="glass-tint glass-btn lg:px-10" onClick={(e) => { e.preventDefault(); go(next.href, { replace: true }); }}>{next.label}</a>
          </div>
        </section>
      </>
    );
  }

  async function turn() {
    if (selected.length !== 1) return;
    setBusy(true);
    setFailed(false);
    const out = await pick(selected[0]!);
    setBusy(false);
    if (!out) return setFailed(true);
    setTurned(out.id);
  }

  return (
    <>
      {bar ? <GlassBar back={back} center={t("app.guidance.draw_meta")} /> : null}
      <div data-page className="-mx-5 flex flex-col gap-4 lg:mx-0">
        <PickerLayout
          eyebrow={guidanceLabel(g, t)}
          title={t("app.guidance.draw_title")}
          lede={lede}
          slots={[{ label: t("app.guidance.slot"), filled: selected.length === 1 }]}
          compactPhone
          fan={<FanPicker back="oracle" size={g.size} selected={selected} limit={1} taken={taken} label={t("app.guidance.fan")} onToggle={(i) => setSelected([i])} />}
          footer={
            <>
              <FormError message={failed ? t("app.guidance.failed") : null} />
              <div className="reading-actions reading-actions-start">
                <button type="button" className="glass-tint glass-btn lg:px-10" disabled={selected.length !== 1 || busy} onClick={() => void turn()}>{t("app.guidance.turn")}</button>
              </div>
              {aside}
              {g.fingerprint ? <FingerprintText fingerprint={g.fingerprint} label={t("app.guidance.fingerprint")} /> : null}
              <p className="m-0 text-xs text-muted">{t("app.guidance.note")}</p>
            </>
          }
        />
      </div>
    </>
  );
}
