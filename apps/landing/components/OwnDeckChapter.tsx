import { CardFace } from "@astro/ui";
import { wording, type Locale } from "@/content/copy";
import { chapterLabel, ownDeckExample } from "@/content/site";
import { ChapterIntro } from "./Chapter";

/** Logging draws from your own physical deck, and sharing a reading as an image. */
export function OwnDeckChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  const last = ownDeckExample[ownDeckExample.length - 1]!;
  return (
    <section id="own" aria-labelledby="h-own" tabIndex={-1} className="border-t border-accent/10 px-5 py-28 sm:px-10">
      <div className="mx-auto grid max-w-[1280px] items-center gap-16 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <ChapterIntro label={chapterLabel("own", copy("landing.own.chapter"))} titleId="h-own" title={copyLines("landing.own.title")} lede={copy("landing.own.lede")} />
          <p className="lede" data-anim="reveal">{copy("landing.own.share")}</p>
        </div>
        <div className="flex flex-wrap items-end justify-center gap-7" data-anim="reveal">
          <div className="panel flex flex-col gap-4 p-5">
            <span className="text-xs uppercase tracking-[0.14em] text-muted">{copy("landing.own.example_label")}</span>
            <div className="flex gap-2.5">
              {ownDeckExample.map((c) => (
                <CardFace key={c.cardId} locale={lang} id={c.cardId} size="sm" reversed={c.reversed} />
              ))}
            </div>
            <span className="text-[13px] text-haze">{copy("landing.own.example_status")}</span>
          </div>
          <figure className="m-0 flex flex-col items-center gap-2">
            <div aria-hidden="true" className="flex h-[266px] w-[150px] flex-col items-center justify-center gap-3 rounded-[18px] border border-accent/40 bg-[radial-gradient(circle_at_50%_30%,#16203A,#06080F_70%)] shadow-[0_30px_60px_rgba(0,0,0,.5)]">
              <CardFace locale={lang} id={last.cardId} size="sm" className="scale-[0.8]" />
              <span className="font-display text-base">Astro</span>
            </div>
            <figcaption className="text-xs text-muted">{copy("landing.own.story_label")}</figcaption>
          </figure>
        </div>
      </div>
    </section>
  );
}
