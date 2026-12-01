import { APP_URL, PAGES } from "./site";
import { wording, type Locale } from "./copy";

export const SITE = "https://astro.midnightpoetry.studio";
const ORG = `${SITE}/#organization`;
const FAQ_KEYS = ["one", "two", "three", "four", "five", "six"] as const;
const IN_LANGUAGE: Record<Locale, string> = { en: "en", zh: "zh-Hans" };

/**
 * Structured data for search engines (schema.org JSON-LD): who makes Astro, the site, the app and its free offer, and
 * the page's questions with their answers, all in the page's language and from the same published wording as the page.
 * Nothing here claims ratings or reviews.
 */
export function structuredData(lang: Locale) {
  const { copy } = wording(lang);
  const page = `${SITE}${PAGES[lang]}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": ORG, name: "Midnight Poetry Studio", url: `${SITE}/` },
      { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "Astro", inLanguage: ["en", "zh-Hans"], publisher: { "@id": ORG } },
      {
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
      },
      {
        "@type": "FAQPage",
        "@id": `${page}#faq`,
        url: page,
        inLanguage: IN_LANGUAGE[lang],
        mainEntity: FAQ_KEYS.map((n) => ({
          "@type": "Question",
          name: copy(`landing.faq.${n}_q`),
          acceptedAnswer: { "@type": "Answer", text: copy(`landing.faq.${n}_a`) }
        }))
      }
    ]
  };
}

/** JSON for a <script type="application/ld+json">: "<" is escaped so published wording can never close the tag. */
export function structuredDataJson(lang: Locale): string {
  return JSON.stringify(structuredData(lang)).replace(/</g, "\\u003c");
}
