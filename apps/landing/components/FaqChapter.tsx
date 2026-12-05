import { wording, type Locale } from "@/content/copy";
import { chapterLabel } from "@/content/site";
import { ChapterIntro } from "./Chapter";

export const FAQ = ["one", "two", "three", "four", "five", "six"] as const;

/** Questions people ask before their first draw. Plain <details>: opens without JavaScript and works with a keyboard. */
export function FaqChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy } = wording(lang);
  return (
    <section id="faq" aria-labelledby="h-faq" tabIndex={-1} className="border-t border-accent/10 bg-[#0A0E1A] px-5 py-28 sm:px-10">
      <div className="mx-auto flex max-w-[880px] flex-col gap-10">
        <ChapterIntro label={chapterLabel("faq", copy("landing.faq.chapter"))} titleId="h-faq" title={copy("landing.faq.title")} align="center" />
        <div className="border-b border-accent/15" data-anim="reveal">
          {FAQ.map((n, i) => (
            <details key={n} className="faq border-t border-accent/15" open={i === 0}>
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-medium">
                <span>{copy(`landing.faq.${n}_q`)}</span>
                <span aria-hidden="true" className="faq-mark text-2xl leading-none text-accent" />
              </summary>
              <p className="m-0 mb-6 max-w-[720px] leading-[1.7] text-haze">{copy(`landing.faq.${n}_a`)}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
