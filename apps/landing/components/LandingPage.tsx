import type { Locale } from "@/content/copy";
import { structuredDataJson } from "@/content/structured";
import { DeeperChapter } from "./DeeperChapter";
import { FaqChapter } from "./FaqChapter";
import { FinalCta } from "./FinalCta";
import { Footer } from "./Footer";
import { GuidanceChapter } from "./GuidanceChapter";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { PromiseChapter } from "./PromiseChapter";
import { SeasonsChapter } from "./SeasonsChapter";
import { TarotChapter } from "./TarotChapter";
import { ThreadChapter } from "./ThreadChapter";
import { WaysScene } from "./WaysScene";
import { WhyChapter } from "./WhyChapter";
import { ZiweiChapter } from "./ZiweiChapter";
import { LazyStarfield } from "./three/LazyStarfield";
import { MotionProvider } from "./motion/MotionProvider";

/** The home page in one language: "/" in English, "/zh/" in Chinese, built from the same wording keys. */
export function LandingPage({ lang }: { lang: Locale }) {
  return (
    <MotionProvider>
      {/* Structured data for search engines. A data block: it never runs as script. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredDataJson(lang, "home") }} />
      <div className="progress" data-anim="progress" aria-hidden="true" />
      <Header lang={lang} />
      <Hero sky={<LazyStarfield />} lang={lang} />
      <WaysScene lang={lang} />
      <TarotChapter lang={lang} />
      <GuidanceChapter lang={lang} />
      <ZiweiChapter lang={lang} />
      <ThreadChapter lang={lang} />
      <SeasonsChapter lang={lang} />
      <DeeperChapter lang={lang} />
      <WhyChapter lang={lang} />
      <PromiseChapter lang={lang} />
      <FaqChapter lang={lang} />
      <FinalCta lang={lang} />
      <Footer lang={lang} />
    </MotionProvider>
  );
}
