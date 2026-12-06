# Liquid glass reading (6 Dec 2026)

Owner request (6 Dec): make the tarot reading feel more futuristic, mockup first. Mockups: canvas page
"Futuristic reading (6 Dec)", boards L1–L6 (L1–L4 phones, L5 desktop, L6 kit).

Owner decisions (6 Dec):

- Direction A (the existing reading screens, not a new 3D picker) with a 3D card flip.
- Glass styled after Apple's Liquid Glass. No glass disc under the cards and no gradient "light orb" background.
- Keep the soft blue glow from board A5 behind the cards.

## Rules

- **Glass is for controls only.** Apple's own rule: Liquid Glass is a layer for controls and navigation that floats
  over the content. Reading text, cards, keywords and seal readouts stay on the plain Orbit night background.
- **Gold stays on the cards** (Orbit rule). Blue for actions. The tinted glass button is Orbit blue.
- **One main action per screen** gets tinted glass; the rest are clear glass.
- **Fallbacks:** "Reduce transparency" (`prefers-reduced-transparency`) and browsers without `backdrop-filter` get a solid
  #1B2336 with the same rim and shape. No edge bending (it works only in Chrome).
- **Motion:** reduced motion keeps the existing 200 ms fade, no lift, no sparks. Sparks also skip on Save-Data and
  when WebGL is unavailable.
- Own icons only (Apple's SF Symbols may only be used in apps on Apple platforms).

## What changes (built to match boards L1–L5)

| Board | Screen | Built |
| --- | --- | --- |
| L1 | Pick one card (phones) | The screen draws its own glass top bar (round back button, "Today's card" centred); no tabs. Soft glow behind the fan; a dial under the fan marks the chosen card's place; "Turn the card" floats as tinted glass at the bottom. |
| L2 | The reveal (after a draw) | Full screen: the card turns over on its own (lift → 3D turn → gold glow) with a burst of gold and blue sparks; Skip at the top right; "Card N · turning · sealed" and "The card was fixed when the deck was sealed" underneath. Then the reading shows, card already face up. Not shown when reopening a reading, or with reduced motion. |
| L3 | Your card (phones) | Top bar: back, the date, and a glass capsule with check-the-shuffle and Share. Large centred card with a slight tilt and gold halo; Upright/Reversed plus keywords as mono pills; the name; the meaning. A floating glass bar: Notes and the tinted "Ask AI or a reader" (opens Ask). No tabs. |
| L4 | Three pairs (phones) | The Past / Present / Future switcher sits in the top bar (glass, with a lens on the chosen pair), Share at the end. A constellation of all six cards on a dashed path, Present raised in the middle; tapping a pair shows it. One pair's text at a time. Same floating bar as L3. |
| L5 | Three pairs (desktop) | Heading, the verify link with the seal under it; a glass Share \| Note capsule and the tinted Ask at the top right. The constellation across the width: cards laid out at their designed sizes (Major 128 × 216, clarifier 92 × 150) so Astro Marseille titles never overflow, then scaled (Present full size, the others 80%). Three columns on a hairline; the chosen pair (Present at first) gets the boxed column with a blue top edge and halo; choose another by its heading or its cards. Inset glass side menu. |

Shared: `.glass`, `.glass-tint`, `.glass-circle`, `.glass-lens`, `.glass-bar`, `.reading-glow` (A5's 10% blue glow) in
`globals.css`; solid #1B2336 where the browser can't blur or the person asks for less transparency. No grid lines and no
gradient backgrounds (owner, 6 Dec). Desktop picker panel: plain ink.

New editable lines (Portal → Text → App → Readings, English and 中文): Skip, Ask AI or a reader, the reveal's two lines,
Share and Note (short), the seal line, and the switcher's screen-reader name.

"Ask AI or a reader" opens Ask, where a question gets its own newly drawn cards (the wording doesn't promise a reading of
these cards). The reveal says "sealed", not "seal ✓": the shuffle is checked on the verify page, not during the reveal.

Tests changed on purpose: reading screens have no bottom tabs on phones (desktop.spec, fan.spec), and the reading's top
bar shows the date (navigation.spec).

## Checks

Lint, types, unit tests and the app build pass. Browser tests run locally against the full stack: draw, desktop, fan,
layout, share, trust, seasons, ask, Astro Marseille, Chinese, reader, own deck, challenge, journal, shell, navigation and
check-in.
