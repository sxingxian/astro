import { wording, type Locale } from "./copy";
import { homeFaq, serviceFaq } from "./faq";
import { APP_URL, pageHref, type PageId } from "./site";

export const SITE = "https://astro.midnightpoetry.studio";
const ORG = `${SITE}/#organization`;
const IN_LANGUAGE: Record<Locale, string> = { en: "en", zh: "zh-Hans" };
const NAV_KEY = { tarot: "landing.header.nav_tarot", guide: "landing.header.nav_guidance", ziwei: "landing.header.nav_ziwei" } as const;

/**
 * Structured data for search engines (schema.org JSON-LD), in the page's language and from the same published wording
 * as the page: who makes Astro and the site on every page; the app and its free offer on the home page; the trail back
 * to the home page on a service page; and each page's own questions with their answers. Nothing claims ratings or reviews.
 */
export function structuredData(lang: Locale, page: PageId = "home") {
  const { copy } = wording(lang);
  const url = `${SITE}${pageHref(page, lang)}`;
  const graph: Record<string, unknown>[] = [
    { "@type": "Organization", "@id": ORG, name: "Midnight Poetry Studio", url: `${SITE}/` },
    { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "Astro", inLanguage: ["en", "zh-Hans"], publisher: { "@id": ORG } }
  ];
  if (page === "home") {
    graph.push({
      "@type": "WebApplication",
      "@id": `${SITE}/#app`,
      name: "Astro",
      url: APP_URL,
      applicationCategory: "LifestyleApplication",
      operatingSystem: "Any (web browser)",
      inLanguage: ["en", "zh-Hans"],
      description: copy("landing.meta.description"),
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: copy("landing.promise.one_title") },
      publisher: { "@id": ORG }
    });
  } else {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: copy("landing.page.home"), item: `${SITE}${pageHref("home", lang)}` },
        { "@type": "ListItem", position: 2, name: copy(NAV_KEY[page]), item: url }
      ]
    });
  }
  const faq = page === "home" ? homeFaq(lang) : serviceFaq(page, lang);
  graph.push({
    "@type": "FAQPage",
    "@id": `${url}#faq`,
    url,
    inLanguage: IN_LANGUAGE[lang],
    mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } }))
  });
  return { "@context": "https://schema.org", "@graph": graph };
}

/** JSON for a <script type="application/ld+json">: "<" is escaped so published wording can never close the tag. */
export function structuredDataJson(lang: Locale, page: PageId = "home"): string {
  return JSON.stringify(structuredData(lang, page)).replace(/</g, "\\u003c");
}
