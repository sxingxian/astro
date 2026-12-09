import { wording, type Locale } from "@/content/copy";
import { homeFaq } from "@/content/faq";
import { plainLabel } from "@/content/site";
import { ChapterIntro } from "./Chapter";
import { FaqList } from "./FaqList";

/** Questions people ask before they start. The same list goes to search engines (content/structured.ts). */
export function FaqChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy } = wording(lang);
  return (
    <section id="faq" aria-labelledby="h-faq" tabIndex={-1} className="border-t border-accent/10 px-5 py-28 sm:px-10">
      <div className="mx-auto flex max-w-[880px] flex-col gap-10">
        <ChapterIntro label={plainLabel(copy("landing.faq.chapter"))} titleId="h-faq" title={copy("landing.faq.title")} align="center" />
        <FaqList items={homeFaq(lang)} />
      </div>
    </section>
  );
}
