# Horizon: the app's new look (24 Dec 2026)

Approved mockups: https://claude.ai/artifact/U4K3g7mCgqYxVRSR3SZoM8 (page "Chosen · Horizon").

## Rules
- Card faces, backs, numbers and lettering stay exactly as they were, and so does the middle of the Zi Wei chart. They set their own colours (`.card-face, .card-back, … .as-before` in `apps/web/src/globals.css`), so theme changes don't reach them.
- One glass world for the whole app (`apps/web/src/world/`). It stands in front of the page (z 20), which sets behind it. Nothing in it can be tapped. A screen that needs it higher registers its edge with `hero.set(...)`; only Today does so far.
- Nothing is drawn over a face-up card.
- The menu is plain words with a gold dot, in this order: Today, Chart, Numbers, Journal, Ask (Desk for readers). Bottom on phones, top from 1024 px.
- White pill: the main action. Outlined pill: the second. Underline: the chosen word. Lettering: Space Grotesk, self-hosted; Geist stays on cards and in the chart's boxes.
- No question bar: Ask is an ordinary page.
- Reduced motion or data saver: one still picture. No WebGL, no graphics chip, or a device that stays too slow: a plain CSS world.

## Stages
1. **Look, world, menu and Today** (this change).
2. Picking and reading: the fan along the world's edge, the flip when a card is picked, the large-card reading, moving between Three pairs. Needs the server to record a pick before it shows the face. Until then the world is away on these screens.
3. Chart, Numbers, Journal and Ask layouts, and what's left.
