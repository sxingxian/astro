# Landing v3: new features, the market gaps, and search engines (1 Dec 2026)

Owner's request (1 Dec): update the landing page for the current feature set and the market gaps Astro answers, so more
people try it, and let Google, Bing and Yahoo crawl it and show it in their results.

Mockups: canvas page "Landing v3 · Features, gaps, search (1 Dec)" (L1 desktop, L2 phone, L3 search and share preview).
Market gaps: the "Astro — Tarot App Market Gaps" doc (24 Nov).

## 1. Page order

| # | Chapter | Status |
|---|---|---|
| I | The sky (hero) | Changed: introduction names the journal, checks and readers; second button "Why Astro is different" opens II; an "at a glance" line (no ads; fixed prices; your own deck; English · 简体中文) |
| II | Why Astro | New: six panels, "Usually" (the complaint) and "In Astro" (the answer), from the market gaps doc's six user complaints |
| III | The deck | Unchanged |
| IV | The pairs | Unchanged |
| V | Your deck | New: logging draws from a physical deck (Plan 5 Part 1) and share images |
| VI | The thread | Unchanged (background now alternates) |
| VII | Seasons | New: the four seasonal spreads (Plan 5 Part 4b) and a link to the other language's page |
| VIII | The promise | Promise iv now names what exists: private reading, delete a free reading, download all data, AI never learns who's asking |
| IX | Go deeper | Says how each paid reading is checked and refunded; reader reviews only from buyers |
| X | Questions | New: six questions as plain `<details>` (no JavaScript); the first starts open |

Chapter numbers come from the page order in code (`chapterLabel` in `content/site.ts`); wording holds names only.
Published wording from before still starts with its old numeral ("II · The deck"); that numeral is dropped, so the
owner's edits survive the renumbering. Portal groups are renamed to the new numbers.

Claims are limited to what the app does today (AI prompts carry "the question and the cards only, never who is asking";
readers see the first name and question; refunds are automatic). No ratings, counts or competitor names. Two lines
mention "Challenge this reading", which the owner can set to Off in Pricing; their portal hints say to edit them then.

## 2. Search engines

- `/robots.txt` (Next metadata route): every crawler allowed, sitemap named. `/admin` is not listed: it already answers
  `noindex` behind Cloudflare Access, and listing it would only advertise it. The app (`astroapp.…`) stays `noindex`.
- `/sitemap.xml`: `/` and `/zh/`, each with `en`, `zh-Hans` and `x-default` alternates.
- Metadata: `robots: index, follow` with large image previews; Open Graph and Twitter `summary_large_image` with a
  1200 × 630 image per language (`public/og/`, made once by `scripts/og-image.py`, cached a day).
- Structured data (JSON-LD, one data block per page, `<` escaped): Organization, WebSite, WebApplication (free offer)
  and FAQPage from the same published wording as the page. No ratings or reviews.
- IndexNow: `public/<key>.txt` and `scripts/indexnow.mjs` after `wrangler deploy`. Bing shares IndexNow pings with
  Yandex, Naver, Seznam and Yep; Yahoo's web results are Bing's. Always exits 0; `INDEXNOW=off` skips it.
- Verification and sitemap submission are done once in the browser (DEPLOYMENT.md §29): a Google Search Console domain
  property by DNS TXT in Cloudflare, then Bing Webmaster Tools imported from Search Console. No verification codes live
  in the code.

## 3. Not done

- Baidu (mainland China) needs a mainland phone number to register and favours hosting in China; not attempted.
- The share images don't follow portal edits to the headline.
- On phones the seasonal cards stack (the mockup showed sideways scrolling); stacking needs no scroll region to make
  keyboard-accessible.
