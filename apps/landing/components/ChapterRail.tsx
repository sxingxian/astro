import { wording, type Locale } from "@/content/copy";
import { chapterIds, chapterLabel, type ChapterId } from "@/content/site";

const LABELS = {
  top: "landing.rail.sky",
  why: "landing.rail.why",
  deck: "landing.rail.deck",
  pairs: "landing.rail.pairs",
  own: "landing.rail.own",
  thread: "landing.rail.thread",
  seasons: "landing.rail.seasons",
  promise: "landing.rail.promise",
  deeper: "landing.rail.deeper",
  faq: "landing.rail.faq"
} as const satisfies Record<ChapterId, string>;

export function ChapterRail({ lang = "en" }: { lang?: Locale } = {}) {
  const { copy } = wording(lang);
  return (
    <nav aria-label={copy("landing.rail.label")} className="absolute right-10 top-1/2 hidden -translate-y-1/2 xl:block" data-anim="hero-intro">
      <ol className="m-0 flex list-none flex-col gap-2.5 p-0 text-right text-xs">
        {chapterIds.map((id, i) => (
          <li key={id}>
            <a href={`#${id}`} className={`no-underline ${i === 0 ? "text-accent" : "text-muted hover:text-moon"}`}>{chapterLabel(id, copy(LABELS[id]))}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
