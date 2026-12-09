import { wording, type Locale } from "@/content/copy";
import { tarotCards } from "@/content/site";
import { CardBack, CardFace } from "@astro/ui";
import { ChapterIntro } from "./Chapter";
import { Ticks } from "./Ticks";

/** Tarot: the sealed shuffle, Three pairs, two decks and your own deck. The picked card turns, then a clarifier reverses. */
export function TarotChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  return (
    <section id="tarot" aria-labelledby="h-tarot" tabIndex={-1} className="border-t border-accent/10 px-5 py-28 sm:px-10">
      <div className="mx-auto grid max-w-[1184px] items-center gap-16 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <ChapterIntro label={copy("landing.tarot.label")} titleId="h-tarot" title={copyLines("landing.tarot.title")} lede={copy("landing.tarot.lede")} />
          <Ticks items={[copy("landing.tarot.tick_1"), copy("landing.tarot.tick_2"), copy("landing.tarot.tick_3")]} />
        </div>
        <div aria-hidden="true" className="tarot-art" data-anim="tarot-art">
          <div data-anim="tarot-fan"><CardBack className="h-[176px] w-[104px]" /></div>
          <div className="flip">
            <div className="flip-in" data-anim="tarot-flip">
              <CardBack className="flip-side flip-back h-[216px] w-[128px]" />
              <CardFace id={tarotCards.picked} size="md" locale={lang} className="flip-side tarot-picked" />
            </div>
          </div>
          {/* Turning this wrapper back by 180° shows the reversed card upright; the motion turns it to reversed. */}
          <div data-anim="tarot-rev"><CardFace id={tarotCards.reversed} size="sm" locale={lang} reversed /></div>
        </div>
      </div>
    </section>
  );
}
