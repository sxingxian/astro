import type { MetadataRoute } from "next";
import { PAGES } from "@/content/site";
import { SITE } from "@/content/structured";

export const dynamic = "force-static";

/** /sitemap.xml: both landing pages, each naming the other language. The app and the portal stay out of search. */
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = { en: `${SITE}${PAGES.en}`, "zh-Hans": `${SITE}${PAGES.zh}`, "x-default": `${SITE}${PAGES.en}` };
  const lastModified = new Date();
  return [
    { url: `${SITE}${PAGES.en}`, lastModified, changeFrequency: "weekly", priority: 1, alternates: { languages } },
    { url: `${SITE}${PAGES.zh}`, lastModified, changeFrequency: "weekly", priority: 0.9, alternates: { languages } }
  ];
}
