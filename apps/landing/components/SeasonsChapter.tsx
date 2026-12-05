import { wording, type Locale } from "@/content/copy";
import { chapterLabel, PAGES } from "@/content/site";
import { ChapterIntro } from "./Chapter";

const SEASONS = ["lny", "mid", "nye", "bday"] as const;

/** The four seasonal spreads, and a link to the page in the other language. */
export function SeasonsChapter({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy, copyLines } = wording(lang);
  const other = lang === "zh" ? "en" : "zh";
  const otherTag = other === "zh" ? "zh-Hans" : "en";
  return (
    <section id="seasons" aria-labelledby="h-seasons" tabIndex={-1} className="border-t border-accent/10 px-5 py-28 sm:px-10">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-12">
        <ChapterIntro label={chapterLabel("seasons", copy("landing.seasons.chapter"))} titleId="h-seasons" title={copyLines("landing.seasons.title")} lede={copy("landing.seasons.lede")} />
        <ul aria-label={copy("landing.seasons.list_label")} className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
          {SEASONS.map((s) => (
            <li key={s} className="panel flex flex-col gap-3 p-6" data-anim="reveal">
              <h3 className="m-0 font-display text-[30px] font-medium leading-tight">{copy(`landing.seasons.${s}_name`)}</h3>
              <span lang={otherTag} className="text-sm text-accent">{copy(`landing.seasons.${s}_alt`)}</span>
              <p className="m-0 leading-relaxed text-haze">{copy(`landing.seasons.${s}_body`)}</p>
              <p className="m-0 mt-auto pt-2 text-[13px] text-muted">{copy(`landing.seasons.${s}_when`)}</p>
            </li>
          ))}
        </ul>
        <p className="m-0 flex flex-wrap items-center gap-x-3 text-[#C9D2E0]" data-anim="reveal">
          <span>{copy("landing.seasons.language")}</span>
          <a href={PAGES[other]} hrefLang={otherTag} lang={otherTag} className="inline-flex min-h-11 items-center">{copy("landing.seasons.language_link")}</a>
        </p>
      </div>
    </section>
  );
}
