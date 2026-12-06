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

## What changes

| Where | Change |
| --- | --- |
| `globals.css` | `.glass`, `.glass-tint`, `.glass-circle`, `.glass-lens`, fallbacks; `.reading-glow` (A5's 10% blue glow); foil edge and gold glow on turned cards; the flip gets a lift, an expo turn and a gold glow that settles. |
| `AppShell` | Phones, deeper screens: the top bar loses its hairline and turns see-through; the back arrow is a round glass button and the screen's name is centred (L1, L3). Desktop: the side menu floats as an inset glass panel (10 px in, 22 px corners); the current item is a glass lens. |
| Picker (`PickerLayout`, `DrawOne`, `DrawThree`, `DrawSeason`) | Soft glow behind the fan; the main button is tinted glass, floating in a bar above the tabs on phones (L1) and in line on desktop. The desktop picker panel is plain ink (its old radial gradient is gone). Fan behaviour unchanged. |
| `FlipCard` + `FlipSparks` | Lift (140 ms) → turn (520 ms, expo) → gold glow settles. The first card of a reading throws a small burst of gold and blue sparks (our own WebGL, about 3 KB, ≤ 120 sparks, removed after 900 ms). A glass **Skip** button (top right of the bar on phones, bottom right on desktop) finishes every flip at once. |
| Reading, one card | Phones: a larger card (152 × 258), centred with the mockup's slight tilt; desktop keeps it in the left column. Glow behind the card; keywords as outlined pills; a glass action bar: Share (tinted) and Notes (jumps to the notes). Phones: the bar floats above the tabs. Desktop: it sits at the top right. |
| Reading, Three pairs | Phones: a glass Past / Present / Future switcher at the top that jumps to each pair, its lens following the pair on screen (all three stay on the page, so screen readers and search still get everything). Desktop: three columns divided by hairlines; Present gets the blue halo. |

The mockup's "Ask AI or a reader" button is left out of the reading page: a paid question draws new cards, so that label
on a reading would promise something it doesn't do. Share is the tinted action instead.

## Not changed

Wording, apart from two new lines (Portal → Text → App → Readings, English and 中文): "Skip" (跳过) on the flip, and the screen-reader name of the Three pairs switcher, "Go to a position" (跳到某个位置). The fan picker's behaviour, the phone bottom
tabs (owner to decide whether they become a glass capsule), Today, Journal, Patterns, Account, the portal, share
images and emails. No new packages and no new outside hosts, so the Content Security Policy doesn't change.

## Left out, on purpose

- The mockups' position dial under the fan: the fan already says "Card 39 of 78" in words.
- The constellation strip of all six cards above the Three pairs text (L4, L5): each pair keeps its two cards in its own
  section, so the cards stay next to their meaning on phones.
- The phone tab bar stays visible on reading screens (the mockups hid it); the glass bars float above it.

## Checks

Lint, types, unit tests and the app build pass. Browser tests run locally against the full stack: draw, desktop, fan,
layout, share, trust, seasons, ask, Astro Marseille, Chinese, reader, own deck, challenge, journal, shell, navigation and
check-in.
