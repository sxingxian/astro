# Orbit: Astro's new look (5 Dec 2026)

Why: Astro looked too much like oraclecards.io (black-indigo page, muted gold, Cormorant Garamond + Inter, a ✦ logo,
gold pill buttons, small uppercase gold labels). Mockups: the canvas page "New look · 3 directions (5 Dec)".

Owner decisions (5 Dec): direction A "Orbit"; font family Geist (Geist Mono for labels); bring back gold, with the
blue retuned to match it; gold option 2, "blue for actions, gold for the cards".

## Colours (packages/tokens)

| Token | Value | Use |
| --- | --- | --- |
| night | #06080F | page |
| ink | #0E1424 | panels |
| nebula | #16203A | raised panels, selected menu item |
| moon | #E6ECF5 | text, light card faces |
| haze | #A9B4C8 | secondary text |
| muted | #7E8BA3 | quiet text, mono labels |
| accent (Orbit blue) | #8CB2FF | buttons, links, focus, hairlines, charts, the shuffle check |
| gold (Halo gold) | #E9B44C | the cards only: trim, the picked card, the turned card's glow, reversed labels, the logo's planet |
| goldDeep | #7A5710 | card numbers on the light faces |

Orbit blue (hue 220°) sits opposite gold (hue 40°) on the colour wheel. Every text pair passes WCAG AA; the pairs are
checked in packages/tokens/test/contrast.test.ts.

In code, `*-accent` classes and `var(--astro-accent)` are the blue; `*-gold` and `var(--astro-gold)` are gold and are
kept for cards. The old `btn-gold` class is now `btn-primary`.

## Type

Geist 400/500/600 for headings and text, Geist Mono 400/500 for labels (`.eyebrow`, `.chapter`, card numbers),
self-hosted from @fontsource (no request to Google). Headings are tightened (letter-spacing about -0.03em). Chinese keeps
the phone's own fonts. Italics in headings became plain gold or blue (Geist italics aren't loaded).

## Shapes and marks

- Logo: `AstroMark` (packages/ui): a gold planet on a blue orbit with a small moon; the name is set in lowercase.
  The admin portal has the same drawing inline (it doesn't use packages/ui). Favicons match.
- Buttons and fields: 12 px corners (no pills); chips 10 px.
- Card back: orbit rings, a gold planet and a moon on #0B1020, gold edge (an SVG in card.css; strokes stay 1 px).
- Card face: light (moon) face, gold edge and inner trim, dark symbol and name, deep-gold mono number.
- Landing hero: a faint star-chart grid, a tilted orbit with a gold planet; the headline's last line is gold.
- Share images and link-preview images (scripts/og-image.py, rerun by hand) follow the same look.
- Emails and the maintenance page use the new colours and a Geist-first system font stack.

## Not changed

Layouts, wording, screens and behaviour. The admin portal keeps its layout and gets the colours and fonts only.
