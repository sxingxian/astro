import { wording, type Locale } from "@/content/copy";
import { guidanceCards } from "@/content/site";
import { CardFace } from "@astro/ui";
import { OracleFace } from "@astro/ui/oracle";
import { ChapterIntro } from "./Chapter";
import { Ticks } from "./Ticks";

/** The guidance card: theme before the tarot, or advice after it. The pictures arrive in that order. */
export function GuidanceChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  const role = (key: "theme" | "advice", id: string, under: "before" | "after", anim: string) => (
    <div className="flex flex-col items-center gap-2.5" data-anim={anim}>
      <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-gold">{copy(`landing.guide.${key}`)}</span>
      <OracleFace id={id} size="md" locale={lang} />
      <span className="font-mono text-[11px] uppercase tracking-[0.04em] text-muted">{copy(`landing.guide.${under}`)}</span>
    </div>
  );
  return (
    <section id="guidance" aria-labelledby="h-guide" tabIndex={-1} className="border-t border-accent/10 bg-[#0A0E1A] px-5 py-28 sm:px-10">
      <div className="mx-auto grid max-w-[1184px] items-center gap-16 lg:grid-cols-2">
        <div aria-hidden="true" className="guide-art" data-anim="guide-art">
          {role("theme", guidanceCards.theme, "before", "guide-theme")}
          <div className="flex gap-2">
            {guidanceCards.tarot.map((id) => (
              <div key={id} data-anim="guide-tarot"><CardFace id={id} size="sm" locale={lang} /></div>
            ))}
          </div>
          {role("advice", guidanceCards.advice, "after", "guide-advice")}
        </div>
        <div className="flex flex-col gap-6">
          <ChapterIntro label={copy("landing.guide.label")} titleId="h-guide" title={copyLines("landing.guide.title")} lede={copy("landing.guide.lede")} />
          <Ticks items={[copy("landing.guide.tick_1"), copy("landing.guide.tick_2"), copy("landing.guide.tick_3")]} />
        </div>
      </div>
    </section>
  );
}
