import { deckCards } from "@astro/cards";
import { describe, expect, it } from "vitest";
import { marseilleArt } from "../src/marseille";

const TAGS = new Set(["g", "path", "circle", "ellipse", "rect"]);
const ATTRS = new Set(["d", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "transform", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-opacity"]);

// A strict reader for the little markup these drawings use: it throws unless tags nest and close properly.
function read(markup: string) {
  const tags: string[] = [];
  const attrs: string[] = [];
  const stack: string[] = [];
  let rest = markup;
  while (rest) {
    if (!rest.startsWith("<")) {
      const text = rest.slice(0, rest.indexOf("<") === -1 ? undefined : rest.indexOf("<"));
      if (text.trim()) throw new Error(`stray text: ${text}`);
      rest = rest.slice(text.length);
      continue;
    }
    const close = /^<\/([a-z]+)>/.exec(rest);
    if (close) {
      if (stack.pop() !== close[1]) throw new Error(`unbalanced </${close[1] ?? ""}>`);
      rest = rest.slice(close[0].length);
      continue;
    }
    const open = /^<([a-z]+)((?:\s+[a-z-]+="[^"<>&]*")*)\s*(\/?)>/.exec(rest);
    if (!open) throw new Error(`bad tag near: ${rest.slice(0, 40)}`);
    tags.push(open[1] ?? "");
    for (const m of (open[2] ?? "").matchAll(/\s([a-z-]+)="/g)) attrs.push(m[1] ?? "");
    if (!open[3]) stack.push(open[1] ?? "");
    rest = rest.slice(open[0].length);
  }
  if (stack.length) throw new Error(`unclosed <${stack.at(-1)}>`);
  return { tags, attrs };
}

describe("marseilleArt", () => {
  it("has a drawing for exactly the 80 cards of the deck", () => {
    expect(Object.keys(marseilleArt).sort()).toEqual(deckCards("astro_marseille").map((c) => c.id).sort());
  });

  it.each(Object.entries(marseilleArt))("%s is plain, well-formed line art", (_id, markup) => {
    const { tags, attrs } = read(markup);
    expect(tags.length).toBeGreaterThan(0);
    for (const t of tags) expect(TAGS, `tag ${t}`).toContain(t);
    for (const a of attrs) expect(ATTRS, `attribute ${a}`).toContain(a);
    expect(markup).not.toMatch(/\bon[a-z]+=|href|style|<script|javascript:/i);
    expect(markup.match(/fill="#E9B44C"/g)).toHaveLength(1);
  });
});
