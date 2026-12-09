# Build plans

Each plan delivers working, tested software on its own branch and pull request.

| # | Plan | Delivers | Status |
| --- | --- | --- | --- |
| 1 | [Foundations and landing page](2026-11-25-foundations-and-landing.md) | Monorepo, CI, design tokens, card catalogue, draw engine (shuffle, fingerprint, verify), the animated landing page v2, Cloudflare deploy for the landing page | Done (PR #1) |
| 2 | [App core](2026-11-26-app-core.md) | Neon schema and migrations run by Cloudflare Workers Builds (`migrate && deploy`), Better Auth (email and password, optional TOTP), guest and member draws (1-card and 3-card two-stage pick), reveal, verify screen, journal, Patterns, 7-day check-in, Turnstile, card meanings for all 78 cards | Done (PR #6) |
| 3 | [Admin portal](2026-11-26-admin-portal.md) | Part A: the admin Worker on /admin* (Cloudflare Access, invite-only staff, required 2-step, step-up codes), roles (owner, admin, moderator, reader), Users, Site settings, Dashboard, audit log, AI services with encrypted keys and three roles (writer, two checkers) with fallbacks. Part B: editing all wording (landing rebuilt on publish, app live), card meanings (owner only), drafts, previews and history | Part A built (PR pending); Part B next |
| 4 | Paid readings | Stripe Checkout with prices per currency, webhooks, AI readings written and cross-checked by three companies, "Challenge this reading", human-reader requests in the app | Later |
| 5 | Growth | Share cards, draw for a friend, log your own physical deck, "Read it yourself first" learning mode, Simplified Chinese with seasonal spreads, PWA | Later |
| 5.4a | [Chinese](2026-12-01-plan5-part4a.md) | Simplified Chinese everywhere: wording, card names and meanings, dates, emails, AI readings, the `/zh/` landing page; per-language publishing and Find a line in the portal; Chinese contact filter | Built (PR pending) |
| MF-B | [Astro Marseille](2026-12-05-astro-marseille.md) | Astro Marseille as a choosable deck: 80-card sealed draw (trump pool 24), the line art, Marseille meanings in English and 中文, Account choice, Site settings switch, AI readings | Built (PR pending) |
| GC | [Guidance card](2026-12-09-guidance-card.md) | Astro Oracle (52 cards, meanings in English and 中文, line art); the guidance card on free readings, own-deck logs and the readers' log (Part A); on paid readings, with readers who read oracle cards choosing its role (Part B) | Stage 1 built (PR #110); Part A built (PR #112); Part B built (PR pending) |

Each plan after plan 1 is written once the plan before it has merged, so it can build on the real code.
