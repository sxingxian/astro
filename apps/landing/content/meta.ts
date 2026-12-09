import type { Metadata } from "next";
import { wording, type Locale } from "./copy";
import { pageHref, type PageId } from "./site";
import { SITE } from "./structured";

/** Each page's share image per language (1200 × 630, made once by scripts/og-image.py and kept in public/og/). */
export function ogImage(page: PageId, lang: Locale): string {
  return page === "home" ? `/og/${lang}.png` : `/og/${page}-${lang}.png`;
}

/** The page's title, description and share preview in its language, naming the same page in the other language. */
export function metadataFor(lang: Locale, page: PageId = "home"): Metadata {
  const { copy } = wording(lang);
  const title = page === "home" ? copy("landing.meta.title") : copy(`landing.page_${page}.meta_title`);
  const description = page === "home" ? copy("landing.meta.description") : copy(`landing.page_${page}.meta_description`);
  const share = page === "home" ? copy("landing.meta.share_description") : description;
  const alt = page === "home" ? copy("landing.hero.title").replace(/\r?\n/g, lang === "zh" ? "" : " ") : copy(`landing.page_${page}.h1`);
  const image = { url: ogImage(page, lang), width: 1200, height: 630, alt };
  return {
    metadataBase: new URL(SITE),
    title,
    description,
    alternates: { canonical: pageHref(page, lang), languages: { en: pageHref(page, "en"), "zh-Hans": pageHref(page, "zh"), "x-default": pageHref(page, "en") } },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    openGraph: {
      title,
      description: share,
      url: `${SITE}${pageHref(page, lang)}`,
      siteName: "Astro",
      type: "website",
      locale: lang === "zh" ? "zh_CN" : "en_GB",
      alternateLocale: lang === "zh" ? ["en_GB"] : ["zh_CN"],
      images: [image]
    },
    twitter: { card: "summary_large_image", title, description: share, images: [image] }
  };
}
