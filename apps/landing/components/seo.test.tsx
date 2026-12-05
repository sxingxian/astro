import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.COPY_PUBLISHED_PATH = join(__dirname, "../test/fixtures/published.json");
});

describe("chapter numbers", () => {
  it("come from the page order, dropping a numeral left in older published wording", async () => {
    const { chapterLabel } = await import("@/content/site");
    expect(chapterLabel("top", "The sky")).toBe("I · The sky");
    expect(chapterLabel("deck", "II · The deck")).toBe("III · The deck");
    expect(chapterLabel("faq", "Questions")).toBe("X · Questions");
    expect(chapterLabel("pairs", "III · 对牌")).toBe("IV · 对牌");
  });
});

describe("search engines", () => {
  it("lists both pages in the sitemap, each naming the other language", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const pages = sitemap();
    expect(pages.map((p) => p.url)).toEqual(["https://astro.midnightpoetry.studio/", "https://astro.midnightpoetry.studio/zh/"]);
    for (const p of pages) expect(p.alternates?.languages).toMatchObject({ en: "https://astro.midnightpoetry.studio/", "zh-Hans": "https://astro.midnightpoetry.studio/zh/" });
  });

  it("lets every crawler in, points at the sitemap and doesn't name the portal", async () => {
    const { default: robots } = await import("@/app/robots");
    const r = robots();
    expect(r.rules).toEqual({ userAgent: "*", allow: "/" });
    expect(r.sitemap).toBe("https://astro.midnightpoetry.studio/sitemap.xml");
    expect(JSON.stringify(r)).not.toContain("admin");
  });

  it("gives each page a share image that exists", async () => {
    const { metadataFor, OG_IMAGE } = await import("@/content/meta");
    for (const lang of ["en", "zh"] as const) {
      expect(existsSync(join(__dirname, "../public", OG_IMAGE[lang]))).toBe(true);
      const og = metadataFor(lang).openGraph as { images: { url: string; width: number }[] };
      expect(og.images[0]).toMatchObject({ url: OG_IMAGE[lang], width: 1200 });
    }
    expect(metadataFor("en").twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("describes the page as structured data, in its language, with the page's own questions", async () => {
    const { structuredData, structuredDataJson } = await import("@/content/structured");
    const graph = structuredData("zh")["@graph"];
    const faq = graph.find((n) => n["@type"] === "FAQPage") as { inLanguage: string; mainEntity: { name: string }[] };
    expect(faq.inLanguage).toBe("zh-Hans");
    expect(faq.mainEntity).toHaveLength(6);
    expect(faq.mainEntity[0]!.name).toMatch(/\p{Script=Han}/u);
    expect(JSON.stringify(graph)).not.toMatch(/aggregateRating|review/i);
    // Published wording can never close the <script> it sits in.
    expect(structuredDataJson("en")).not.toContain("<");
  });
});

describe("the new chapters", () => {
  it("render the market gaps, own deck, seasons and questions in both languages", async () => {
    const { WhyChapter } = await import("./WhyChapter");
    const { OwnDeckChapter } = await import("./OwnDeckChapter");
    const { SeasonsChapter } = await import("./SeasonsChapter");
    const { FaqChapter } = await import("./FaqChapter");
    const why = renderToStaticMarkup(<WhyChapter />);
    expect(why).toContain("II · Why Astro");
    expect(why.match(/<li /g)).toHaveLength(6);
    expect(renderToStaticMarkup(<OwnDeckChapter />)).toContain("Six of Cups, reversed");
    const seasons = renderToStaticMarkup(<SeasonsChapter />);
    expect(seasons).toContain('href="/zh/"');
    expect(seasons).toContain('lang="zh-Hans"');
    expect(renderToStaticMarkup(<SeasonsChapter lang="zh" />)).toContain('href="/"');
    const faq = renderToStaticMarkup(<FaqChapter />);
    expect(faq.match(/<details/g)).toHaveLength(6);
    expect(faq).toContain("<details class=\"faq border-t border-accent/15\" open=\"\">");
    expect(renderToStaticMarkup(<FaqChapter lang="zh" />)).toContain("X · 常见问题");
  });
});
