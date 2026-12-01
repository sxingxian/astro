import type { Locale } from "@/content/copy";
import { DeckChapter } from "./DeckChapter";
import { DeeperChapter } from "./DeeperChapter";
import { FinalCta } from "./FinalCta";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Hero } from "./Hero";
import { PairsChapter } from "./PairsChapter";
import { PromiseChapter } from "./PromiseChapter";
import { ThreadChapter } from "./ThreadChapter";
import { LazyStarfield } from "./three/LazyStarfield";
import { MotionProvider } from "./motion/MotionProvider";

/** The landing page in one language: "/" in English, "/zh/" in Chinese, built from the same wording keys. */
export function LandingPage({ lang }: { lang: Locale }) {
  return (
    <MotionProvider>
      <div className="progress" data-anim="progress" aria-hidden="true" />
      <Header lang={lang} />
      <Hero sky={<LazyStarfield />} lang={lang} />
      <DeckChapter lang={lang} />
      <PairsChapter lang={lang} />
      <ThreadChapter lang={lang} />
      <PromiseChapter lang={lang} />
      <DeeperChapter lang={lang} />
      <FinalCta lang={lang} />
      <Footer lang={lang} />
    </MotionProvider>
  );
}
