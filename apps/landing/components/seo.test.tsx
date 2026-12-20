import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.COPY_PUBLISHED_PATH = join(__dirname, "../test/fixtures/published.json");
});

const PAGES = ["home", "tarot", "oracle", "guide", "ziwei"] as const;
const SITE = "https://astro.midnightpoetry.studio";

describe("labels", () => {
  it("drop a chapter numeral left in older published wording", async () => {
    const { plainLabel } = await import("@/content/site");
    expect(plainLabel("VI · The thread")).toBe("The thread");
    expect(plainLabel("III · 对牌")).toBe("对牌");
    expect(plainLabel("Questions")).toBe("Questions");
  });
});

describe("search engines", () => {
  it("lists all ten pages in the sitemap, each naming its twin", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const urls = sitemap().map((p) => p.url);
    expect(urls).toEqual([
      `${SITE}/`, `${SITE}/zh/`,
      `${SITE}/tarot/`, `${SITE}/zh/tarot/`,
      `${SITE}/oracle-cards/`, `${SITE}/zh/oracle-cards/`,
      `${SITE}/guidance-cards/`, `${SITE}/zh/guidance-cards/`,
      `${SITE}/zi-wei-dou-shu/`, `${SITE}/zh/zi-wei-dou-shu/`
    ]);
    const zw = sitemap().find((p) => p.url === `${SITE}/zh/zi-wei-dou-shu/`)!;
    expect(zw.alternates?.languages).toMatchObject({ en: `${SITE}/zi-wei-dou-shu/`, "zh-Hans": `${SITE}/zh/zi-wei-dou-shu/` });
  });

  it("lets every crawler in, points at the sitemap and doesn't name the portal", async () => {
    const { default: robots } = await import("@/app/robots");
    const r = robots();
    expect(r.rules).toEqual({ userAgent: "*", allow: "/" });
    expect(r.sitemap).toBe(`${SITE}/sitemap.xml`);
    expect(JSON.stringify(r)).not.toContain("admin");
  });

  it("gives every page its own title, description and a share image that exists", async () => {
    const { metadataFor, ogImage } = await import("@/content/meta");
    const titles = new Set<string>();
    for (const page of PAGES) {
      for (const lang of ["en", "zh"] as const) {
        expect(existsSync(join(__dirname, "../public", ogImage(page, lang)))).toBe(true);
        const meta = metadataFor(lang, page);
        titles.add(String(meta.title));
        const og = meta.openGraph as { images: { url: string; width: number }[] };
        expect(og.images[0]).toMatchObject({ url: ogImage(page, lang), width: 1200 });
        expect(String(meta.description).length).toBeLessThanOrEqual(160);
      }
    }
    expect(titles.size).toBe(10);
  });

  it("describes each page as structured data, in its language, with its own questions", async () => {
    const { structuredData, structuredDataJson } = await import("@/content/structured");
    const types = (page: (typeof PAGES)[number]) => structuredData("en", page)["@graph"].map((n) => n["@type"]);
    expect(types("home")).toEqual(["Organization", "WebSite", "WebApplication", "FAQPage"]);
    expect(types("ziwei")).toEqual(["Organization", "WebSite", "BreadcrumbList", "FAQPage"]);
    const graph = structuredData("zh", "ziwei")["@graph"];
    const faq = graph.find((n) => n["@type"] === "FAQPage") as { inLanguage: string; url: string; mainEntity: { name: string }[] };
    expect(faq.inLanguage).toBe("zh-Hans");
    expect(faq.url).toBe(`${SITE}/zh/zi-wei-dou-shu/`);
    expect(faq.mainEntity).toHaveLength(5);
    expect(faq.mainEntity[0]!.name).toMatch(/\p{Script=Han}/u);
    expect((structuredData("en")["@graph"].find((n) => n["@type"] === "FAQPage") as { mainEntity: unknown[] }).mainEntity).toHaveLength(9);
    for (const page of PAGES) {
      expect(JSON.stringify(structuredData("en", page))).not.toMatch(/aggregateRating|review/i);
      // Published wording can never close the <script> it sits in.
      expect(structuredDataJson("en", page)).not.toContain("<");
    }
  });
});

describe("the home page sections", () => {
  it("render the three ways, tarot, guidance cards, Zi Wei and the questions in both languages", async () => {
    const { WaysScene } = await import("./WaysScene");
    const { TarotChapter } = await import("./TarotChapter");
    const { GuidanceChapter } = await import("./GuidanceChapter");
    const { ZiweiChapter } = await import("./ZiweiChapter");
    const { FaqChapter } = await import("./FaqChapter");
    const ways = renderToStaticMarkup(<WaysScene />);
    expect(ways.match(/class="ways-step"/g)).toHaveLength(4);
    for (const href of ["/tarot/", "/oracle-cards/", "/guidance-cards/", "/zi-wei-dou-shu/"]) expect(ways).toContain(`href="${href}"`);
    expect(renderToStaticMarkup(<WaysScene lang="zh" />)).toContain('href="/zh/zi-wei-dou-shu/"');
    expect(renderToStaticMarkup(<TarotChapter />)).toContain("Six of Cups, reversed");
    const guide = renderToStaticMarkup(<GuidanceChapter />);
    expect(guide).toContain('aria-label="Courage"');
    expect(guide).toContain('aria-label="Clarity"');
    const ziwei = renderToStaticMarkup(<ZiweiChapter />);
    expect(ziwei.match(/data-anim="zw-cell"/g)).toHaveLength(12);
    expect(ziwei).toContain("https://astroapp.midnightpoetry.studio/chart");
    const faq = renderToStaticMarkup(<FaqChapter />);
    expect(faq.match(/<details/g)).toHaveLength(9);
    expect(faq).toContain('<details class="faq border-t border-accent/15" open="">');
  });

  it("renders a service page with its table, questions and links to the other two", async () => {
    const { ServicePage } = await import("./ServicePage");
    const html = renderToStaticMarkup(<ServicePage service="guide" lang="en" />);
    expect(html).toContain("Oracle guidance cards, drawn beside your tarot");
    expect(html).toContain("Same price as without it");
    expect(html.match(/<details class="faq/g)).toHaveLength(5);
    expect(html).toContain('href="/tarot/"');
    expect(html).toContain('href="/zi-wei-dou-shu/"');
    expect(html).toContain('aria-current="page"');
    expect(renderToStaticMarkup(<ServicePage service="tarot" lang="zh" />)).toContain('href="/zh/guidance-cards/"');
  });

  it("renders the oracle cards page (spec 2026-12-20 Part D): four rows, five questions, links to the other three", async () => {
    const { ServicePage } = await import("./ServicePage");
    const html = renderToStaticMarkup(<ServicePage service="oracle" lang="en" />);
    expect(html).toContain("Oracle cards, read on their own");
    expect(html.match(/<tr>/g)).toHaveLength(5);
    expect(html).toContain("Oracle three: keep, release, embrace");
    expect(html.match(/<details class="faq/g)).toHaveLength(5);
    for (const href of ["/tarot/", "/guidance-cards/", "/zi-wei-dou-shu/"]) expect(html).toContain(`href="${href}"`);
    const zh = renderToStaticMarkup(<ServicePage service="oracle" lang="zh" />);
    expect(zh).toContain("神谕卡，单独来读");
    expect(zh).toContain('href="/zh/tarot/"');
  });
});
