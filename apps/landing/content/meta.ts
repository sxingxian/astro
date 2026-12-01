import type { Metadata } from "next";
import { wording, type Locale } from "./copy";
import { PAGES } from "./site";

const SITE = "https://astro.midnightpoetry.studio";

/** Each page's title and description in its language, naming the other language's page (hreflang). */
export function metadataFor(lang: Locale): Metadata {
  const { copy } = wording(lang);
  return {
    metadataBase: new URL(SITE),
    title: copy("landing.meta.title"),
    description: copy("landing.meta.description"),
    alternates: { canonical: PAGES[lang], languages: { en: PAGES.en, "zh-Hans": PAGES.zh, "x-default": PAGES.en } },
    openGraph: {
      title: copy("landing.meta.title"),
      description: copy("landing.meta.share_description"),
      url: `${SITE}${PAGES[lang]}`,
      siteName: "Astro",
      type: "website",
      locale: lang === "zh" ? "zh_CN" : "en_GB"
    }
  };
}
