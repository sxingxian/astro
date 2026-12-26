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
3. **Chart, Numbers, Journal and Ask**, and the readings that were left (below).

## Picking (stage 2)
- One screen for every draw: `apps/web/src/draw/Picker.tsx`. The fan stands on the world's edge; a tapped card flies to its place and turns over (`PickedCard.tsx`, GSAP). A picked card is final.
- **A pick is saved before its face is sent.** `POST …/pick` with `partial: true` carries every place picked so far in the stage. The server only ever adds to what's saved (`pick()` in `packages/app-core/src/draw/service.ts`), returns only saved cards, and still reveals the order and salt once the reading is complete. Without `partial` a stage must be sent whole, as before: Telegram partners do that.
- A lost answer can be sent again; two tabs can't pick different cards; coming back shows the cards already turned. A paid reading left half-picked keeps them when Astro picks the rest.
- Faces, names and the flight load while the person is choosing (`faceParts.tsx`).
- **Today's focus is four outlined pills** (`.chip`), white when chosen (owner, 26 Dec: "I won't be able to tell that I can click on it"). Plain underlined words are only for a choice where one is always chosen; where none may be, use pills. What's in the fan ("Trumps · 24 cards") is said once, under it.

## Reading (stage 2)
- One card (`CardOpening.tsx`): the card large before the whole world, its name very large.
- Three pairs and Oracle three (`Wheel.tsx`): one stands on the horizon, the others wait at its sides. The wheel and the world turn together, by tab, swipe, side tap or arrow keys.
- Cards are already face up: the old full-screen reveal and Skip are gone.
- Seasonal and larger spreads use the same wheel, one card at each place, starting at the first (stage 3).

## The other pages (stage 3)
- A menu page starts with `PageHead`: its name, large and light, and a choice of plain words at the right. Lists stand on open space with a thin line between rows (`.line-list`); boxes are kept for forms and panels of detail. Forms keep their pill switches.
- **Chart:** the middle is untouched. This month's palace is gold, a tapped one has a white edge. Beside the simple chart (under it on phones) stands this month's reading until a palace is tapped; "Your month" brings it back.
- **Numbers:** the number of the day stands inside the world (`DayOrb`); with a Daily pass a small one stands beside the top 5. The fixed line about draws stays.
- **Journal:** a month at a time (`journal/Calendar.tsx`). `GET /api/journal?month=now|YYYY-MM&filter=` gives the whole month (up to 300 from each source), where the person is, and the months that have something, for the arrows. The chosen day is in the address, so Back returns to it. The old paged list still answers without `month`, for apps opened before the update.
- **Ask:** the question first, then who reads (with the price), then the spread. Nothing about paying changed.

## The world and the sliding address bar (reported 24 Dec)
On phones and tablets the visible window grows as the address bar slides away, long before the page is laid out again. A `fixed inset-0` box stays short until then, so the world was cut off above the bottom edge. Its box is now always 100vh. Low, it hangs from the bottom like the menu; risen, from the top with the card (`holdTo` in `world/place.ts`). Never size it from `inset-0`.

## What moves, as in the approved mockup (24 Dec)
Checked against the mockup's own code, screen by screen. Only Reduce Motion stops it (not Data Saver); a device that can't keep up gets a less finely drawn world first, and the plain one only if that isn't enough.
- **Everywhere:** 120 stars twinkle behind the page (`createSky`), and the world's threads and rim drift, about 30 pictures a second.
- **Today and readings:** the card sways side to side, floats and nods, each at its own pace (`.sway`). Today's deck turns 1.1° a second on phones, 0.7° on wide screens.
- **Readings:** ice, violet and pink without the gold (`cool`), and two rings of light circle the world.
- **Numbers:** the same rings, and a dial of ticks and arcs turns around the number (`dial`).
- **Picking:** the light travels with the card, swells as it turns (`glow`), and a band of light crosses the face as it lands.
- **Three pairs and spreads:** the cards rise from behind the world as the reading opens.

## Screens appear whole (owner, 24 Dec)

- A screen never shows half of itself. `Whole` (apps/web/src/Whole.tsx) keeps it out of sight until every part is in; `useData`, `Loading` and the card art report to it, so new screens follow the rule by themselves.
- Everything a screen needs is asked for at the tap, together (`screenData`); the old screen stays up for up to 0.6 s.
- Longer waits look the same everywhere: the sky, the world, the line at the top and, after 0.6 s, a quiet "Loading". No grey boxes.
- A draw that is already done, or starts with a guidance card, goes there directly, without showing the fan.
- `e2e/whole.spec.ts` opens every screen on a slow connection and fails if what can be read changes after it first shows.

## The world between screens and in the background (owner, 24 Dec)

- Every change of screen is one glide (`between`, `glide` in `world/place.ts`): the world sets off from wherever it stands, circle or horizon, starts gently and arrives in about a second. A late picture never makes it leap.
- A screen can only take away its own place (`hero.set` gives back how), so one that leaves late can't leave the world stuck low.
- Phones take the graphics away from pages in the background. The plain night stands in at once and the living world is made again when they come back.
- The threads are drawn from a small noise texture, not worked out per pixel: cheaper, and the same on every graphics chip (some phones showed jagged patches). 60 pictures a second where the device keeps up; it steps down in sharpness, then to 30.
- A screen's words and cards fade in over 0.28 s. No movement at all with motion turned off.

## A connection that freezes (owner, 24 Dec)

A phone's connection can stop without failing. On 24 Dec it held everything for 66 seconds and Ask stayed on "Loading".

- Each try waits 12 seconds at most, then once more (`api.ts`), then the usual error with Try again.
- Screens people move between are shown as last seen (this tab's memory, 10 minutes) when the answer takes over 0.3 s, and update when it comes. Never screens that send people on, nor forms (`KEPT` in `prefetch.ts`).
- "Loading" changes after 6 seconds to say so, with Try again: a reload, because a new connection is what ends it.
- A reading's page asks again only once the last answer is in.

## The share image (owner, 24 Dec)
Every card is drawn as its own deck prints it: title, number, drawing, and upside down when reversed. A card typed from the person's own oracle deck shows its name and a small planet, never someone else's artwork. All cards of a spread are on it, as large as the space allows. Around them: the night sky, the glass world on its horizon with the invitation on it, and ASTRO at the top; one card has the light behind it. Without a graphics chip a plain world stands there. It is still made on the device, and nothing is uploaded.
