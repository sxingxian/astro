import { wording, type Locale } from "@/content/copy";
import { linksFor, pageHref } from "@/content/site";
import { ChapterIntro } from "./Chapter";
import { ChartGrid } from "./ChartGrid";
import { Ticks } from "./Ticks";

/** Zi Wei Dou Shu: what's free, the Daily pass, readings and privacy. The palaces light up around the chart. */
export function ZiweiChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  const links = linksFor(lang);
  // "Free: …" lines lead with their label, set in white.
  const lead = (text: string) => {
    const m = /^([^:：]{1,24}[:：])\s*(.*)$/s.exec(text);
    return m ? <><b className="font-medium text-moon">{m[1]}</b> {m[2]}</> : text;
  };
  return (
    <section id="ziwei" aria-labelledby="h-ziwei" tabIndex={-1} className="border-t border-accent/10 px-5 py-28 sm:px-10">
      <div className="mx-auto grid max-w-[1184px] items-center gap-16 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <ChapterIntro label={copy("landing.ziwei.label")} titleId="h-ziwei" title={copyLines("landing.ziwei.title")} lede={copy("landing.ziwei.lede")} />
          <Ticks items={[lead(copy("landing.ziwei.free")), lead(copy("landing.ziwei.pass")), lead(copy("landing.ziwei.readings")), copy("landing.ziwei.privacy")]} />
          <div className="flex flex-wrap gap-3" data-anim="reveal">
            <a className="btn-primary" href={links.chart}>{copy("landing.hero.secondary")}</a>
            <a className="btn-ghost" href={pageHref("ziwei", lang)}>{copy("landing.ziwei.more")}</a>
          </div>
        </div>
        <div className="ziwei-art" data-anim="ziwei-art">
          <ChartGrid lang={lang} cell={96} anim="zw-cell" className="chart-grid--large" />
        </div>
      </div>
    </section>
  );
}
