import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardFace } from "../src/CardFace";

describe("CardFace", () => {
  it("turns a reversed card upside down as a whole, with the label below and outside it", () => {
    const html = renderToStaticMarkup(<CardFace id="the-star" reversed reversedLabel="Reversed" />);
    const img = /<div role="img"[^>]*>/.exec(html)?.[0] ?? "";
    expect(img).toContain('aria-label="The Star, reversed"');
    expect(img).toContain("rotate(180deg)");
    expect(html).not.toMatch(/<svg[^>]*rotate/);
    // The label is a caption after the card, so it never turns upside down with it.
    expect(html).toMatch(/<\/div><figcaption[^>]*>Reversed<\/figcaption><\/figure>$/);
  });

  it("leaves an upright card as it is, with no label", () => {
    const html = renderToStaticMarkup(<CardFace id="the-star" reversedLabel="Reversed" />);
    expect(html).not.toContain("rotate(180deg)");
    expect(html).not.toContain("Reversed");
    expect(html).toContain('aria-label="The Star"');
  });

  it("draws a Marseille drawing in place of the glyph, at 1.25 times the glyph height", () => {
    const html = renderToStaticMarkup(<CardFace id="the-star" size="md" art='<circle cx="80" cy="100" r="5"></circle>' />);
    expect(html).toContain('viewBox="0 0 160 200"');
    expect(html).toContain('width="64" height="80"');
    expect(html).toContain('<circle cx="80" cy="100" r="5"></circle>');
    expect(html).not.toContain('viewBox="0 0 64 60"');
  });

  it("marks a Medieval Feathers card with the quill, but not an Astro Marseille card, whose drawing has its own", () => {
    const deck = { numeral: "VIII", title: "La Justice" };
    expect(renderToStaticMarkup(<CardFace id="justice" deck={deck} />)).toContain("card-mark");
    const html = renderToStaticMarkup(<CardFace id="justice" deck={deck} art='<circle cx="80" cy="100" r="5"></circle>' />);
    expect(html).not.toContain("card-mark");
    expect(html).toContain(">VIII<");
    expect(html).toContain('aria-label="La Justice, Justice"');
    // The drawing can come with the deck's face, as deckFace gives it.
    expect(renderToStaticMarkup(<CardFace id="justice" deck={{ ...deck, art: '<circle cx="80" cy="100" r="5"></circle>' }} />)).toBe(html);
  });
});
