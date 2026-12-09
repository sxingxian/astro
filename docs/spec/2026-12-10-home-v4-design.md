# Landing v4: three ways to read (10 Dec 2026)

Approved mockups: the canvas "Astro: Screen Mockups", pages **Home v4 · All services and search (10 Dec)** (H1 to H5) and **Home v4 · Opening, today's look (10 Dec)** (O1 and O3, option A).

## What changes

- **Opening (O1, O3).** Today's centred look stays: starfield, orbit rings, star grid, the big two-line headline with a gold second line, the lede, two buttons, the note, the glance line and the side menu on wide screens. The single card back becomes three objects above the headline: the guidance card Courage (tilted left), the tarot card back (centre, tilts with the pointer and bobs) and a small Zi Wei chart (tilted right). Each is a link to its section (`#guidance`, `#tarot`, `#ziwei`) with a mono label and arrow. The objects themselves are hidden from screen readers; each link's name is its label. Headline: "A card for today. / A chart for your life." Buttons: Draw today's card (app `/today`), Build my free chart (app `/chart`).
- **Motion.** On load the three ways rise in, then the headline lines, then the rest. Scrolling through the opening drifts the guidance card left, the chart right and the card back up, and fades the words. Reduced motion: a plain fade, nothing moves with the scroll.
- **Below the opening (H1).** Three ways scene (sticky picture that turns tarot → guidance card → chart), Tarot, Guidance card, Zi Wei Dou Shu, Journal, Seasons, Readings, Why Astro, Promise, Questions (9), closing call, footer with four columns. The Deck, Pairs and Your deck chapters are gone; their points moved into Tarot.
- **Service pages (H3).** `/tarot/`, `/guidance-cards/`, `/zi-wei-dou-shu/` and the same under `/zh/`: breadcrumb, headline, a "what's free" table, five questions, links to the other two.
- **Search.** Each of the 8 pages has its own title, description, canonical, hreflang pair, share image and structured data (Organization, WebSite, plus WebApplication on the home page or BreadcrumbList on a service page, and FAQPage). Sitemap and IndexNow list all 8. No ratings or reviews are claimed.

## No sideways scrolling

`main` uses `overflow-x: clip` (unlike `hidden`, it keeps `position: sticky` working for the scroll scenes). Wide pictures shrink with CSS `zoom` on phones instead of overflowing; tables scroll inside their own box. A browser test opens all 8 pages at 360 and 1280 px, tries a sideways wheel, scrolls to the bottom, and checks the page is never wider than the screen and never scrolled sideways.

## Wording

All new lines are portal-editable keys in `@astro/copy` (English defaults in `src/landing.ts`, Chinese in `src/zh/landing.ts`). New in the opening: `landing.hero.ways_label`, `way_guide`, `way_tarot`, `way_ziwei`, `glance_label`, `glance_1`–`glance_4`, and the side menu `landing.rail.*`.

## Not on the landing page yet

Numbers (until the lawyer's review) and Telegram readings (until the bot is live).
