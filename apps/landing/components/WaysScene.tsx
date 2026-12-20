import { wording, type Locale } from "@/content/copy";
import { guidanceCards, heroCardId, oracleThree, pageHref, SERVICES } from "@/content/site";
import { CardFace } from "@astro/ui";
import { OracleFace } from "@astro/ui/oracle";
import { ChapterIntro } from "./Chapter";
import { ChartGrid } from "./ChartGrid";

/**
 * The ways to read: Tarot, Oracle, guidance cards (Tarot + Oracle) and Zi Wei Dou Shu. On desktop with motion, one
 * picture holds still beside the steps and turns from a tarot card into an oracle card, then a guidance card, then a
 * Zi Wei chart as they scroll past (motion/timelines/scenes.ts). Otherwise (phones, reduced motion, no JavaScript)
 * each step shows its own picture above its words.
 */
export function WaysScene({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  const picture = {
    tarot: <CardFace id={heroCardId} size="md" locale={lang} />,
    oracle: <OracleFace id={oracleThree[0]} size="md" locale={lang} />,
    guide: <OracleFace id={guidanceCards.theme} size="md" locale={lang} />,
    ziwei: <ChartGrid lang={lang} cell={44} stars={false} centre={false} />
  } as const;
  return (
    <section id="ways" aria-labelledby="h-ways" tabIndex={-1} className="ways border-t border-accent/10 bg-[#0A0E1A] px-5 py-24 sm:px-10" data-step="1">
      <div className="mx-auto flex max-w-[1184px] flex-col gap-10">
        <ChapterIntro label={copy("landing.ways.label")} titleId="h-ways" title={copyLines("landing.ways.title")} />
        <div className="ways-grid">
          <div className="ways-stage-wrap" aria-hidden="true">
            <div className="ways-stage">
              <svg className="ways-orbit" data-anim="ways-orbit" viewBox="0 0 440 440">
                <g fill="none" stroke="rgba(140,178,255,.22)">
                  <circle cx="220" cy="220" r="170" />
                  <ellipse cx="220" cy="220" rx="215" ry="70" transform="rotate(-18 220 220)" />
                </g>
                <circle cx="420" cy="160" r="4" fill="#8CB2FF" />
              </svg>
              <div className="ways-card" data-anim="ways-tarot"><CardFace id={heroCardId} size="md" locale={lang} /></div>
              <div className="ways-card" data-anim="ways-oracle"><OracleFace id={oracleThree[0]} size="md" locale={lang} /></div>
              <div className="ways-card" data-anim="ways-guide"><OracleFace id={guidanceCards.theme} size="md" locale={lang} /></div>
              <div className="ways-chart" data-anim="ways-chart"><ChartGrid lang={lang} cell={80} stars={false} anim="ways-cell" /></div>
              <ol className="ways-dots m-0 list-none p-0 font-mono">
                {SERVICES.map((s, i) => (
                  <li key={s} className="ways-dot"><i />{`0${i + 1} ${copy(`landing.ways.${s}_short`)}`}</li>
                ))}
              </ol>
            </div>
          </div>
          <ol className="ways-steps m-0 list-none p-0">
            {SERVICES.map((s, i) => (
              <li key={s} className="ways-step" data-anim="reveal">
                <div className="ways-pic" aria-hidden="true">{picture[s]}</div>
                <div className="ways-copy">
                  <span className="chapter">{`0${i + 1} · ${copy(`landing.ways.${s}_label`)}`}</span>
                  <h3 className="m-0 text-[clamp(1.6rem,3vw,2.15rem)] font-semibold leading-tight tracking-[-0.04em]">{copy(`landing.ways.${s}_title`)}</h3>
                  <p className="m-0 max-w-[460px] text-[17px] leading-relaxed text-haze">{copy(`landing.ways.${s}_body`)}</p>
                  <a href={pageHref(s, lang)} className="flex min-h-11 items-center">{copy(`landing.ways.${s}_link`)}</a>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
