import { wording, type Locale } from "@/content/copy";
import { chapterLabel } from "@/content/site";
import { ChapterIntro } from "./Chapter";

const GAPS = ["one", "two", "three", "four", "five", "six"] as const;

/** The market gaps: what tarot apps usually get wrong, and what Astro does instead. */
export function WhyChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  return (
    <section id="why" aria-labelledby="h-why" tabIndex={-1} className="border-t border-accent/10 bg-[#0A0E1A] px-5 py-28 sm:px-10">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-12">
        <ChapterIntro label={chapterLabel("why", copy("landing.why.chapter"))} titleId="h-why" title={copyLines("landing.why.title")} lede={copy("landing.why.lede")} align="center" />
        <ul className="m-0 grid list-none gap-4 p-0 md:grid-cols-2 lg:grid-cols-3">
          {GAPS.map((n) => (
            <li key={n} className="panel flex flex-col gap-5 p-6 sm:p-7" data-anim="reveal">
              <p className="m-0 text-[13px] tracking-[0.04em] text-muted">
                {copy("landing.why.usually")}
                <span className="mt-1.5 block text-[17px] font-medium tracking-normal text-[#C9D2E0]">{copy(`landing.why.${n}_old`)}</span>
              </p>
              <p className="m-0 text-[13px] tracking-[0.04em] text-accent">
                {copy("landing.why.astro")}
                <span className="mt-1.5 block text-base leading-relaxed tracking-normal text-moon">{copy(`landing.why.${n}_new`)}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
