import type { Metadata } from "next";
import { wording, type Locale } from "./copy";
import { PAGES } from "./site";
import { SITE } from "./structured";

/** The share image for each language (1200 × 630, made once by scripts/og-image.py and kept in public/og/). */
export const OG_IMAGE: Record<Locale, string> = { en: "/og/en.png", zh: "/og/zh.png" };

/** Each page's title, description and share preview in its language, naming the other language's page (hreflang). */
export function metadataFor(lang: Locale): Metadata {
  const { copy } = wording(lang);
  const image = { url: OG_IMAGE[lang], width: 1200, height: 630, alt: copy("landing.hero.title").replace(/\r?\n/g, lang === "zh" ? "" : " ") };
  return {
    metadataBase: new URL(SITE),
    title: copy("landing.meta.title"),
    description: copy("landing.meta.description"),
    alternates: { canonical: PAGES[lang], languages: { en: PAGES.en, "zh-Hans": PAGES.zh, "x-default": PAGES.en } },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    openGraph: {
      title: copy("landing.meta.title"),
      description: copy("landing.meta.share_description"),
      url: `${SITE}${PAGES[lang]}`,
      siteName: "Astro",
      type: "website",
      locale: lang === "zh" ? "zh_CN" : "en_GB",
      alternateLocale: lang === "zh" ? ["en_GB"] : ["zh_CN"],
      images: [image]
    },
    twitter: { card: "summary_large_image", title: copy("landing.meta.title"), description: copy("landing.meta.share_description"), images: [image] }
  };
}
