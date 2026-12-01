import type { Locale } from "@/content/copy";
import { structuredDataJson } from "@/content/structured";
import { DeckChapter } from "./DeckChapter";
import { DeeperChapter } from "./DeeperChapter";
import { FaqChapter } from "./FaqChapter";
import { FinalCta } from "./FinalCta";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { OwnDeckChapter } from "./OwnDeckChapter";
import { PairsChapter } from "./PairsChapter";
import { PromiseChapter } from "./PromiseChapter";
import { SeasonsChapter } from "./SeasonsChapter";
import { ThreadChapter } from "./ThreadChapter";
import { WhyChapter } from "./WhyChapter";
import { LazyStarfield } from "./three/LazyStarfield";
import { MotionProvider } from "./motion/MotionProvider";

/** The landing page in one language: "/" in English, "/zh/" in Chinese, built from the same wording keys. */
export function LandingPage({ lang }: { lang: Locale }) {
  return (
    <MotionProvider>
      {/* Structured data for search engines. A data block: it never runs as script. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataJson(lang) }} />
      <div className="progress" data-anim="progress" aria-hidden="true" />
      <Header lang={lang} />
      <Hero sky={<LazyStarfield />} lang={lang} />
      <WhyChapter lang={lang} />
      <DeckChapter lang={lang} />
      <PairsChapter lang={lang} />
      <OwnDeckChapter lang={lang} />
      <ThreadChapter lang={lang} />
      <SeasonsChapter lang={lang} />
      <PromiseChapter lang={lang} />
      <DeeperChapter lang={lang} />
      <FaqChapter lang={lang} />
      <FinalCta lang={lang} />
      <Footer lang={lang} />
    </MotionProvider>
  );
}
