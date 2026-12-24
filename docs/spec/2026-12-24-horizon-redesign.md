# Horizon: the app's new look (24 Dec 2026)

Approved mockups: https://claude.ai/artifact/U4K3g7mCgqYxVRSR3SZoM8 (page "Chosen · Horizon").

## Rules
- Card faces, backs, numbers and lettering stay exactly as they were, and so does the middle of the Zi Wei chart. They set their own colours (`.card-face, .card-back, … .as-before` in `apps/web/src/globals.css`), so theme changes don't reach them.
- One glass world for the whole app (`apps/web/src/world/`). It stands in front of the page (z 20), which sets behind it. Nothing in it can be tapped. A screen that needs it higher, or whole, gives it a place with `hero.set(...)`.
- Nothing is drawn over a face-up card.
- The menu is plain words with a gold dot, in this order: Today, Chart, Numbers, Journal, Ask (Desk for readers). Bottom on phones, top from 1024 px.
- White pill: the main action. Outlined pill: the second. Underline: the chosen word. Lettering: Space Grotesk, self-hosted; Geist stays on cards and in the chart's boxes.
- No question bar: Ask is an ordinary page.
- Reduced motion or data saver: one still picture. No WebGL, no graphics chip, or a device that stays too slow: a plain CSS world.

## Stages
1. **Look, world, menu and Today.**
2. **Picking and reading** (below).
3. Chart, Numbers, Journal and Ask layouts, and what's left.

## Picking (stage 2)
- One screen for every draw: `apps/web/src/draw/Picker.tsx`. The fan stands on the world's edge; a tapped card flies to its place and turns over (`PickedCard.tsx`, GSAP). A picked card is final.
- **A pick is saved before its face is sent.** `POST …/pick` with `partial: true` carries every place picked so far in the stage. The server only ever adds to what's saved (`pick()` in `packages/app-core/src/draw/service.ts`), returns only saved cards, and still reveals the order and salt once the reading is complete. Without `partial` a stage must be sent whole, as before: Telegram partners do that.
- A lost answer can be sent again; two tabs can't pick different cards; coming back shows the cards already turned. A paid reading left half-picked keeps them when Astro picks the rest.
- Faces, names and the flight load while the person is choosing (`faceParts.tsx`).

## Reading (stage 2)
- One card (`CardOpening.tsx`): the card large before the whole world, its name very large.
- Three pairs and Oracle three (`Wheel.tsx`): one stands on the horizon, the others wait at its sides. The wheel and the world turn together, by tab, swipe, side tap or arrow keys.
- Cards are already face up: the old full-screen reveal and Skip are gone.
- Seasonal and larger spreads keep their layout for now.
