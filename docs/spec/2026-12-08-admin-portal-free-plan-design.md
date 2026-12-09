# Astro admin portal on Workers Free (Stage 3)

Status: **approved by the owner, 8 Dec 2026**: approach, Stage 0 gate, 5-minute staff pass, one switch-over.
Stopgap: PR #107 (no link prefetching). Stage 0: `apps/admin-api`, DEPLOYMENT.md §36.

## Why

8 Dec, 23:48 SGT: `/admin/ai` showed Error 1102 ("Worker exceeded CPU time limit"), together with four other pages
the nav had prefetched in the same second.

astro-admin, last 7 days (Cloudflare → Observability):

| Page | CPU per request (avg / max) |
|---|---|
| /admin/ai | 294 / 795 ms (one render 1,092 ms) |
| /admin | 296 / 875 ms |
| /admin/users | up to 935 ms |
| /admin/text (legal) | 534 / 1,000 ms |
| /admin/cards | up to 1,252 ms |
| sign-in | 303 / 541 ms |

Workers Free allows about 10 ms. Cloudflare tolerated it until now; it won't reliably. This is the same
Next.js-on-the-Worker problem the app had on 27 Nov, and the 27 Nov design
(`2026-11-27-free-plan-architecture-design.md`) already listed the portal as **Stage 3**.

## Approach (same as the app, already proven)

- **Pages:** a new `apps/admin-web`: React + Vite + React Router + Tailwind, built to static files and served by
  Cloudflare at `/admin/*` with no Worker run (single-page-app fallback). Same components, tokens and wording; the
  screens look and behave as now, so no mockup is needed. The Tiptap legal editor already runs in the browser and
  moves over as it is.
- **Data Worker:** `astro-admin` becomes a small Hono Worker that only runs for `/admin/api/*`
  (`run_worker_first`), same route `astro.midnightpoetry.studio/admin*`. It keeps the Workers AI binding and the
  `astro-readings` queue producer.
- **Business logic reused:** everything in `apps/admin/lib` takes a database handle and moves across unchanged,
  with its tests.
- **One read per screen:** each page gets one `GET /admin/api/<page>` answering in one database round trip. The
  existing write routes keep their paths and checks.

## Keeping each request small

- **Database over HTTPS** (Neon's HTTPS driver) for reads, as astro-api does; the places that need a transaction
  use Neon's WebSocket driver, as astro-api does. Hyperdrive is retired for the portal afterwards.
- **Staff pass:** a signed cookie (`astro-admin.pass`: user, session, staff role, two-step; bound to the portal
  session token; 5 minutes; `HttpOnly`, `Secure`, `SameSite=Strict`, path `/admin/api`) so ordinary page reads skip
  the session lookup. **Every write re-checks the session and role in the database**, as now, and so do sign-in,
  two-step, step-up codes, key changes and role changes.

## Security (same or better)

- Better Auth stays for staff sign-in, mandatory two-step and step-up codes; Turnstile stays; the AI key stays
  encrypted and never leaves the Worker.
- Pages hold no data; every check runs in the Worker or the database.
- Strict page security policy from a fixed header: scripts only from the site and Turnstile, no inline scripts, no
  framing.
- Origin checks and rate limits on writes stay as they are.

## Stages

0. **Measure first (gate).** A separate Worker `astro-admin-api` with the staff sign-in check, the pass and the AI
   settings read only, on `astro.midnightpoetry.studio/admin/api/v2/*` (the portal is untouched). If the median
   ordinary request is over 6 ms on Cloudflare, stop and come back to the owner.
1. **Shell and core:** sign-in, two-step, nav, Overview, AI settings, Settings, Team, Users.
2. **The rest:** Text and legal editor, Cards, Pricing, Orders, Readers, Earnings, Reviews, Audit.
3. **Switch-over:** one PR swaps the Next.js portal for the new one, ports the Playwright suites, adds a CPU-budget
   test in CI like astro-api's, and removes the Next.js portal.

Each stage: tests first, full suites green, a PR, merged only when the owner says "merge". Deploys stay on
Cloudflare Workers Builds, not GitHub Actions.

## Owner steps (Cloudflare website only, in DEPLOYMENT.md with each PR)

- Stage 0: create `astro-admin-api` with three secrets (§36).
- Switch-over: the portal Worker gets the Neon `astro_admin` address and the pass secret; afterwards the astro-admin
  Hyperdrive configuration can be deleted.
- A day later: Observability check, median under 5 ms and no CPU errors.

## Owner decided (8 Dec)

1. Approach and the Stage 0 gate: approved.
2. Staff pass lifetime: 5 minutes.
3. One switch-over at the end.
