# Guidance card (Astro Oracle) Implementation Plan

> **For agentic workers:** steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One oracle card beside the tarot. People with an account choose Theme, Advice or None per reading (remembered)
and draw a sealed guidance card from Astro Oracle, Astro's own 52-card deck, on their daily card, Three pairs and
seasonal spreads. Paid readings can add one (the person draws it; a real reader who reads oracle cards decides its
role). Own-deck logs can draw from Astro Oracle or record a card from the person's own oracle deck in their own words.

**Spec:** `docs/spec/2026-12-09-guidance-card-design.md` (approved 9 Dec 2026 with the §12 calls as written). Mockups:
canvas page "Guidance card (9 Dec)", boards G1–G14.

**Tech stack:** Hono API, React web app (Vite), Next.js portal, Neon Postgres + Drizzle, Vitest, Playwright.

## Global constraints

- Workers Free: one extra 52-card shuffle and SHA-256 per draw with a guidance card, inside the existing database call.
  No new request on Today or the landing page. Oracle art and meanings are their own chunks.
- The tarot carries the reading. Screens, meanings and prompts never let the guidance card overrule it.
- Oracle ids are `oracle-<name>`; never in a tarot pool, never accepted where a tarot id is expected (and the reverse).
- Oracle cards are always upright. Positions are 0–51.
- Roles: `theme`, `advice`; the person's choice adds `none`. A real-reader paid guidance card has no role until the
  reader sets it; delivery needs one.
- Typed own-deck oracle cards: deck ≤ 60, card 1–60, words ≤ 280 characters, hidden and direction characters refused,
  rendered as text only, quoted data in prompts.
- Expand only: migration 0026 works with the code before it; the 12-argument `start_draw` stays.
- Every new line of wording has English and 中文, editable in Portal → Text → App → Guidance card. Dates show as
  "01 Jan 2016".
- The portal is being rebuilt (admin Stage 0–3, PR #108). Portal changes here go into the current Next.js portal, kept
  small (one setting row, one Card library deck, one read-only reader column) so they port across unchanged.

## Stages and pull requests

1. **Stage 1, deck content (PR 1):** the 52 cards with English and 中文 names; meanings (keywords, message, as the
   theme, as the advice) in English and 中文; the line art and the oracle card face and back; tests. A canvas page with
   all 52 drawn cards for the owner's review. Nothing on screen changes yet.
2. **Part A, free readings (PR 2):** data, draws, screens, logs, readers' switch, portal.
3. **Part B, paid readings (PR 3):** Ask, checkout, the pick flows, routing, the Desk's role choice, AI prompts.

Each PR is merged only when the owner says so. Part A builds on Stage 1, and Part B on Part A.

---

### Stage 1 · Task 1: Oracle cards

**Files:** create `packages/cards/src/oracle.ts`; modify `packages/cards/src/index.ts`; test
`packages/cards/test/oracle.test.ts`.

- [ ] `ORACLE_SETS = ["suns", "moons", "stars", "orbits"]`, `oracleCards` (52: id, set, number 1–52, English name,
  Chinese name), `isOracleCard(id)`, `oracleCard(id)`, `oracleName(id, locale)`, `ORACLE_IDS`.
- [ ] Tests: 52 unique ids, 13 per set, no id shared with a tarot card or the extras, `getCard()` refuses oracle ids.

### Stage 1 · Task 2: Oracle meanings

**Files:** create `packages/meanings/src/oracle/{types,suns,moons,stars,orbits,index}.ts` and
`packages/meanings/src/oracle/zh/{suns,moons,stars,orbits,index}.ts`; add exports `./oracle` and `./oracle/zh`; test
`packages/meanings/test/oracle.test.ts`.

- [ ] `OracleMeaning { cardId; keywords: [string, string, string]; message: string; asTheme: string; asAdvice: string }`.
- [ ] `ORACLE_FIELDS` (keywords, message, as_theme, as_advice with limits), `oracleMeaning(id)`,
  `oracleMeaningIn(id, locale)`, `applyOracleOverrides(m, overrides)` with keys `oracle.<id>.<field>`.
- [ ] Tests: a meaning per card in each language; English message 50–90 words; one-sentence role lines; no
  predictive promises ("will"), no tarot card names; overrides apply.

### Stage 1 · Task 3: Oracle art

**Files:** create `packages/ui/src/oracle/{art,OracleFace,OracleBack,index}.tsx`; `card.css` classes `oracle-face`,
`oracle-back`; export `./oracle`; test `packages/ui/test/oracle.test.ts(x)`.

- [ ] Each card's drawing is one path `d` (gold stroke, no markup), drawn in a 160 × 200 box, plus the set's sign.
- [ ] `OracleFace({ id, size, locale })` (night face, gold border and trim, sign, glyph, name in mono) and
  `OracleBack`. No `dangerouslySetInnerHTML`.
- [ ] Tests: a drawing for each of the 52; `d` only uses path commands and numbers; faces render the name.

### Stage 1 · Task 4: Review page

- [ ] Canvas page "Astro Oracle · the 52 cards" with every face, generated from the code's drawings, plus the
  meanings' names and role lines.

---

### Part A · Task 5: Data (migration 0026)

**Files:** `packages/db/src/schema.ts`, `packages/db/migrations/0026_guidance_card.sql`, DB tests.

- [ ] `user.guidance_role` (theme/advice/none, default advice), `user.paid_guidance` (on/off remembered),
  `user.oracle_deck_name`, `reader_profile.reads_oracle` (default false), `reader_log_entry.guidance` jsonb.
- [ ] `guidance_card` as spec §8 (exactly one link, role/source checks, sealed vs typed columns).
- [ ] `start_draw` 13-argument overload storing the guidance card with a new draw; grants as before.
- [ ] Setting `guidance_cards` (boolean, default false, `settings.edit`).

### Part A · Task 6: Draw service and API

- [ ] `startDraw(…, role)`: with the switch on, signed in and role ≠ none, seal a 52-card oracle shuffle beside the
  tarot decks; `user.guidance_role` saved. Guests never.
- [ ] `pickGuidance(actor, sessionId, position)`: Theme only before the first tarot pick; Advice only once the tarot is
  complete; repeat returns the same card.
- [ ] `pick()` refuses a tarot pick while a Theme card is unpicked (`wrong_stage`).
- [ ] Reading shape gains `guidance: { role, source, size, fingerprint, card?, reveal? , typed? }`.
- [ ] Seasons: `startSeason(…, role)` the same way.
- [ ] Routes: `POST /draw/start` and `/season/start` accept `guidance`; `POST /draw/guidance`.

### Part A · Task 7: Screens

- [ ] Today: the Guidance card row (G1) with Theme · Advice · None and the explainer sheet; only when the switch is on
  and signed in. Seasons use the same choice.
- [ ] Draw: the guidance fan (G2) before (Theme) or after (Advice) the tarot fan, its own fingerprint; Advice left
  undrawn shows "Draw your guidance card" on the reading.
- [ ] Reading: the guidance row (G3), Three pairs desktop band and phone stop (G4), seasons.
- [ ] Journal chip, Patterns block, share image, verify's second seal, data download.

### Part A · Task 8: Own-deck logs and the readers' log

- [ ] Log a draw (G7): None / Astro Oracle (sealed draw on the reading after saving) / My oracle deck (typed).
- [ ] Readers' Record a reading: optional oracle card (typed); CSV export.

### Part A · Task 9: Readers' switch and portal

- [ ] Desk → Profile: "I read oracle cards" (G13), saved per tap, audit-logged.
- [ ] Portal: Site settings switch with a four-card preview (G11); Card library → Astro Oracle (owner only, English
  and 中文); Readers page column.

---

### Part B · Task 10: Ask and checkout

- [ ] Ask row (G5): AI with Theme/Advice; a chosen oracle reader with no role; tarot-only readers and Any reader get
  "No guidance card". Server checks at checkout and payment (refund if the reader turned it off).

### Part B · Task 11: Pick flows and routing

- [ ] Person picks: guidance after (Advice) or before (Theme) the tarot for AI; last for readers.
- [ ] Reader picks: "Draw your guidance card" after payment (G6); request routed once drawn; random after 24 h.
- [ ] Queue, offers, claims and assignment filter on `reads_oracle`.

### Part B · Task 12: Desk role choice (G14) and AI

- [ ] Read it as Theme · Advice; Send disabled until chosen; locked at delivery; only the assigned reader.
- [ ] Prompts: guidance line, role rules, typed-card quoting; checker and screen rules; challenges.

---

## Review focus

1. A Theme card must be picked before the tarot; an Advice card only after it (database and API tests).
2. A guest or a switched-off site never gets a guidance card; a started reading keeps its card if switched off.
3. Old Worker during deploy: the 12-argument `start_draw` still works after 0026.
4. Typed text never reaches HTML or prompts unquoted.
5. A real-reader guidance card reaches only readers who read oracle cards; only the assigned reader sets its role.
