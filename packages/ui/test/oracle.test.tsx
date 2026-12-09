import { ORACLE_IDS } from "@astro/cards";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OracleBack, OracleFace, oracleArt, SET_SIGNS } from "../src/oracle";

// Path data: commands, numbers, separators. Anything else (a quote, an angle bracket, a letter outside the command set) fails.
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/;

describe("Astro Oracle art", () => {
  it("has a drawing for exactly the 52 cards", () => {
    expect(Object.keys(oracleArt).sort()).toEqual([...ORACLE_IDS].sort());
  });

  it("holds only path data and a planet inside the 64 × 64 box", () => {
    for (const [id, art] of Object.entries(oracleArt)) {
      expect(art.d, id).toMatch(PATH);
      expect(art.d.length, id).toBeLessThan(900);
      for (const n of art.planet) expect(n >= 0 && n <= 64, id).toBe(true);
    }
    for (const d of Object.values(SET_SIGNS)) expect(d).toMatch(PATH);
  });

  it("draws every face with its name, sign and drawing, never as injected markup", () => {
    for (const id of ORACLE_IDS) {
      const html = renderToStaticMarkup(<OracleFace id={id} />);
      expect(html).toContain('class="oracle-face');
      expect(html).toContain(`d="${oracleArt[id]!.d}"`);
    }
    const zh = renderToStaticMarkup(<OracleFace id="oracle-patience" locale="zh" size="sm" />);
    expect(zh).toContain('aria-label="耐心"');
    expect(zh).toContain(">耐心</span>");
    const xs = renderToStaticMarkup(<OracleFace id="oracle-patience" size="xs" />);
    expect(xs).not.toContain("oracle-name");
    expect(xs).not.toContain("oracle-sign");
  });

  it("refuses a tarot id and hides the back from screen readers", () => {
    expect(() => renderToStaticMarkup(<OracleFace id="the-star" />)).toThrow(RangeError);
    expect(renderToStaticMarkup(<OracleBack />)).toContain('aria-hidden="true"');
  });
});
