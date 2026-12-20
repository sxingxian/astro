import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  process.env.COPY_PUBLISHED_PATH = join(__dirname, "../test/fixtures/published.json");
});

describe("published wording in the built page", () => {
  // The first test pays for loading the page modules and all the wording cold (over 5 s on a busy CI runner).
  it("shows overrides, keeps markup as text, and shows the version in the footer", { timeout: 20_000 }, async () => {
    const { Hero } = await import("./Hero");
    const { Footer } = await import("./Footer");
    const hero = renderToStaticMarkup(<Hero sky={null} />);
    expect(hero).toContain("Each night,");
    expect(hero).toContain("a new card.");
    expect(hero).not.toContain("<script>alert(1)</script>");
    expect(hero).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    const footer = renderToStaticMarkup(<Footer />);
    expect(footer).toContain("v7");
    expect(footer).toContain("For reflection and entertainment.");
  });
});

describe("the Chinese page (Plan 5 Part 4a)", () => {
  it("shows Chinese wording, names each card in Chinese and opens the app in Chinese", async () => {
    const { Hero } = await import("./Hero");
    const { TarotChapter } = await import("./TarotChapter");
    const { Header } = await import("./Header");
    const hero = renderToStaticMarkup(<Hero sky={null} lang="zh" />);
    expect(hero).toMatch(/\p{Script=Han}/u);
    expect(hero).toContain("https://astroapp.midnightpoetry.studio/today?lang=zh");
    // Card names in Chinese inside the pictures' labels.
    expect(renderToStaticMarkup(<TarotChapter lang="zh" />)).toMatch(/aria-label="\p{Script=Han}+/u);
    const header = renderToStaticMarkup(<Header lang="zh" />);
    expect(header).toContain('href="/"');
    expect(header).toContain(">English<");
  });

  it("names each page's twin in the other language in its metadata", async () => {
    const { metadataFor } = await import("@/content/meta");
    for (const lang of ["en", "zh"] as const) {
      expect(metadataFor(lang).alternates?.languages).toEqual({ en: "/", "zh-Hans": "/zh/", "x-default": "/" });
      expect(metadataFor(lang, "ziwei").alternates?.languages).toEqual({ en: "/zi-wei-dou-shu/", "zh-Hans": "/zh/zi-wei-dou-shu/", "x-default": "/zi-wei-dou-shu/" });
    }
    expect(metadataFor("zh").title).toMatch(/\p{Script=Han}/u);
    expect(metadataFor("zh", "tarot").alternates?.canonical).toBe("/zh/tarot/");
  });
});
