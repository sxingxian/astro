import type { MetadataRoute } from "next";
import { PAGE_IDS, pageHref } from "@/content/site";
import { SITE } from "@/content/structured";

export const dynamic = "force-static";

/** /sitemap.xml: every page in both languages, each naming its twin. The app and the portal stay out of search. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PAGE_IDS.flatMap((page) => {
    const languages = { en: `${SITE}${pageHref(page, "en")}`, "zh-Hans": `${SITE}${pageHref(page, "zh")}`, "x-default": `${SITE}${pageHref(page, "en")}` };
    const priority = page === "home" ? 1 : 0.8;
    return (["en", "zh"] as const).map((lang) => ({ url: `${SITE}${pageHref(page, lang)}`, lastModified, changeFrequency: "weekly" as const, priority: lang === "en" ? priority : priority - 0.1, alternates: { languages } }));
  });
}
