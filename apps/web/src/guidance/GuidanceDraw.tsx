import type { GuidanceView } from "@astro/app-core/draw/guidance";
import { oracleName } from "@astro/cards";
import { useState, type ReactNode } from "react";
import { useFaces } from "../draw/faces";
import { Picker, Seal } from "../draw/Picker";
import { Loading } from "../data";
import { go } from "../nav";
import { useOracle } from "../oracle";
import { useSession } from "../session";
import { GlassBar } from "../shell/GlassBar";
import { guidanceLabel } from "./GuidanceBlock";

/**
 * Drawing a sealed guidance card (boards G2 and G6) from the 52 Astro Oracle backs, on the same screen as every draw,
 * then its message. Shared by the daily draws and paid readings: only the words around it and where it leads differ.
 * A card with no role yet (a real reader sets it) shows Astro's message alone.
 */
export function GuidanceDraw({ g, taken, back, lede, aside, pick, next }: { g: GuidanceView; /** Both's Theme card place, when drawing its Advice card. */ taken?: number[]; back: string; lede: string; aside?: ReactNode; pick: (position: number) => Promise<{ id: string } | null>; next: { href: string; label: string } }) {
  const { t } = useSession();
  const oracle = useOracle(true);
  const faces = useFaces("oracle");
  const [turned, setTurned] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  if (!oracle) return <Loading />;
  const card = (reading ? turned : null) ?? g.card?.id ?? null;

  if (card) {
    const m = oracle.meaning(card);
    return (
      <>
        <GlassBar back={back} center={t("app.guidance.draw_meta")} />
        <section data-page aria-labelledby="g-h" className="flex flex-col items-center gap-5 pb-28 text-center">
          <span className="text-sm text-gold">{guidanceLabel(g, t)}</span>
          <div className="reading-glow flex justify-center py-2"><oracle.Face id={card} size="md" locale={t.locale} /></div>
          <h1 id="g-h" className="m-0 font-display text-[40px] font-light leading-[1.05] tracking-[-0.03em]">{oracleName(card, t.locale)}</h1>
          <p className="m-0 text-haze">{m.keywords.join(t.locale === "zh" ? "、" : ", ")}</p>
          <p className="m-0 max-w-[560px] text-left leading-relaxed text-haze">{m.message}</p>
          {g.role ? <p className="m-0 max-w-[560px] text-left leading-relaxed">{g.role === "theme" ? m.asTheme : m.asAdvice}</p> : null}
          <div className="reading-actions reading-actions-start lg:self-center">
            <a href={next.href} className="glass-tint glass-btn lg:px-10" onClick={(e) => { e.preventDefault(); go(next.href, { replace: true }); }}>{next.label}</a>
          </div>
        </section>
      </>
    );
  }

  return (
    <>
      <GlassBar back={back} center={t("app.guidance.draw_meta")} />
      <div data-page>
        <Picker
          title={t("app.guidance.draw_title")}
          doneTitle={t("app.draw.here_one")}
          note={<><span className="block text-gold">{guidanceLabel(g, t)}</span>{lede}</>}
          deck={{ size: g.size, picks: [] }}
          labels={[t("app.guidance.slot")]}
          taken={taken}
          fanLabel={t("app.guidance.fan")}
          oracle
          faces={faces}
          pick={async (places) => {
            const out = await pick(places[0]!);
            if (!out) return null;
            setTurned(out.id);
            return [{ position: places[0]!, cardId: out.id, orientation: "upright" }];
          }}
          next={{ label: t("app.guidance.open_message"), go: () => setReading(true) }}
          small={
            <>
              {aside}
              <Seal fingerprint={g.fingerprint} label={t("app.guidance.fingerprint")} />
              <p className="m-0">{t("app.guidance.note")}</p>
            </>
          }
        />
      </div>
    </>
  );
}
