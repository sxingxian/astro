import type { ReactNode } from "react";
import { wording, type Locale } from "@/content/copy";
import { guidanceCards, linksFor } from "@/content/site";
import { CardBack } from "@astro/ui";
import { OracleFace } from "@astro/ui/oracle";
import { ChartGrid } from "./ChartGrid";
import { StaticSky } from "./StaticSky";

/** Side menu on wide screens: section id → its label. */
const RAIL = [
  ["top", "landing.rail.sky"],
  ["tarot", "landing.rail.tarot"],
  ["guidance", "landing.rail.guide"],
  ["ziwei", "landing.rail.ziwei"],
  ["thread", "landing.rail.thread"],
  ["seasons", "landing.rail.seasons"],
  ["deeper", "landing.rail.deeper"],
  ["why", "landing.rail.why"],
  ["promise", "landing.rail.promise"],
  ["faq", "landing.rail.faq"]
] as const;

/**
 * The opening, in the centred look the site launched with. The single card back became three objects, one for each way
 * to read (guidance card, tarot, Zi Wei chart); each opens its section further down.
 */
export function Hero({ sky, lang = "en" }: { sky?: ReactNode; lang?: Locale }) {
  const { copy, copyLines } = wording(lang);
  const links = linksFor(lang);
  const way = (href: string, label: string, drift: string, art: ReactNode, lift: string) => (
    <li data-anim="hero-way">
      <a href={href} className="hero-way" data-anim={drift}>
        <div aria-hidden="true" className={`hero-way-art ${lift}`}>{art}</div>
        <span className="hero-way-label">
          {label}
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6h8M7 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
        </span>
      </a>
    </li>
  );
  return (
    <section id="top" aria-labelledby="h-sky" tabIndex={-1} className="relative flex min-h-[900px] justify-center overflow-hidden text-center">
      <StaticSky />
      <div aria-hidden="true" className="sky-grid pointer-events-none absolute inset-0" />
      {sky}
      <div aria-hidden="true" className="orbit absolute left-1/2 top-[50%] h-[1060px] w-[1060px] -translate-x-1/2 -translate-y-1/2">
        <svg viewBox="0 0 1060 1060" className="h-full w-full">
          <circle cx="530" cy="530" r="300" fill="none" stroke="rgba(140,178,255,.16)" />
          <circle cx="530" cy="530" r="400" fill="none" stroke="rgba(140,178,255,.12)" strokeDasharray="2 8" />
          <circle cx="530" cy="530" r="520" fill="none" stroke="rgba(140,178,255,.06)" strokeDasharray="60 14" />
          <ellipse cx="530" cy="530" rx="500" ry="170" fill="none" stroke="rgba(140,178,255,.14)" transform="rotate(-14 530 530)" />
          <circle cx="1013" cy="406" r="4" fill="#E9B44C" />
          <circle cx="47" cy="654" r="3" fill="#8CB2FF" />
        </svg>
      </div>
      <div className="relative flex w-full max-w-[1100px] flex-col items-center gap-7 px-5 pb-20 pt-8 sm:px-10 sm:pt-10">
        <ul aria-label={copy("landing.hero.ways_label")} className="hero-ways">
          {way("#guidance", copy("landing.hero.way_guide"), "hero-guide", <OracleFace id={guidanceCards.theme} size="lg" locale={lang} />, "hero-way-art--left")}
          {way(
            "#tarot",
            copy("landing.hero.way_tarot"),
            "hero-tarot",
            <div className="[perspective:1000px]">
              <div data-anim="hero-card" className="[transform-style:preserve-3d]">
                <CardBack className="h-[212px] w-[128px] [transform:rotateY(-24deg)_rotateX(10deg)] shadow-[0_30px_80px_rgba(0,0,0,.6),0_0_80px_rgba(233,180,76,.18)]" />
              </div>
            </div>,
            ""
          )}
          {way("#ziwei", copy("landing.hero.way_ziwei"), "hero-chart", <ChartGrid lang={lang} cell={34} stars={false} />, "hero-way-art--right")}
        </ul>
        <div data-anim="hero-out" className="flex flex-col items-center gap-7">
          <h1 id="h-sky" className="m-0 max-w-[1000px] font-display text-[clamp(2.25rem,8vw,6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">
            {copyLines("landing.hero.title").map((line, i, all) =>
              // The last line is the gold one.
              i === all.length - 1 ? (
                <span key={i} className="line"><em className="line-in not-italic text-gold" data-anim="hero-line">{line}</em></span>
              ) : (
                <span key={i}><span className="line"><span className="line-in" data-anim="hero-line">{line}</span></span>{" "}</span>
              )
            )}
          </h1>
          <p className="lede text-center" data-anim="hero-intro">{copy("landing.hero.lede")}</p>
          <div className="flex w-full flex-col justify-center gap-3.5 sm:w-auto sm:flex-row sm:flex-wrap" data-anim="hero-intro">
            <a className="btn-primary" href={links.today}>{copy("landing.hero.primary")}</a>
            <a className="btn-ghost" href={links.chart}>{copy("landing.hero.secondary")}</a>
          </div>
          <p className="m-0 text-[13px] text-muted" data-anim="hero-intro">{copy("landing.hero.note")}</p>
          <ul aria-label={copy("landing.hero.glance_label")} className="m-0 flex list-none flex-wrap justify-center gap-x-7 gap-y-2.5 p-0 text-sm text-[#C9D2E0]" data-anim="hero-intro">
            {(["landing.hero.glance_1", "landing.hero.glance_2", "landing.hero.glance_3", "landing.hero.glance_4"] as const).map((key) => (
              <li key={key} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-1.5 w-1.5 flex-none rounded-full bg-accent" />
                {copy(key)}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <nav aria-label={copy("landing.rail.label")} className="absolute right-10 top-1/2 hidden -translate-y-1/2 xl:block" data-anim="hero-intro">
        <ol className="m-0 flex list-none flex-col gap-2.5 p-0 text-right text-xs">
          {RAIL.map(([id, key], i) => (
            <li key={id}>
              <a href={`#${id}`} className={`no-underline ${i === 0 ? "text-accent" : "text-muted hover:text-moon"}`}>{copy(key)}</a>
            </li>
          ))}
        </ol>
      </nav>
    </section>
  );
}
