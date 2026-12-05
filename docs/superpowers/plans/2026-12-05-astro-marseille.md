# Astro Marseille (Medieval Feathers Part B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People with an account can choose Astro Marseille, Astro's own 80-card Marseille deck, for their daily card, Three pairs, seasonal spreads and AI readings. It is shuffled and sealed like the Astro deck, and shown with Astro's own line art, Marseille numbers and titles, and its own Marseille meanings. The owner offers it with one switch.

**Architecture:** One more deck id, `astro_marseille`, for Astro's own draws, beside Part A's physical decks. The draw service picks the card pools from the session's deck: 80 cards, or a trump pool of 24 and a Minor pool of 56 for Three pairs. The deck is fixed on `draw_session.deck` when the draw starts. The art is 80 SVG drawings, and the Marseille meanings are a second meaning set (English and Chinese). Both are separate chunks, loaded only for Marseille readings. Overrides for the meanings use keys prefixed `marseille.` in the existing meanings text.

**Tech Stack:** Hono API, React web app (Vite), Next.js portal, Neon Postgres + Drizzle, Vitest, Playwright.

**Spec:** `docs/spec/2026-12-05-medieval-feathers-deck-design.md` §8 (mockups: canvas page "Medieval Feathers deck (5 Dec)", boards B1–B6; art boards A1–A3). Builds on Part A, PR #90, which must merge first.

## Global Constraints

- Workers Free: 10 ms CPU per request, never suggest a paid plan. Shuffling 80 cards costs the same as 78; no new requests on the landing page or for Astro-deck users.
- Deck ids: `astro`, `astro_marseille` for Astro's own draws (`user.deck`); Part A's `astro`, `medieval_feathers` for logs (`user.log_deck`). A log form never accepts `astro_marseille`, and a sealed draw never uses `medieval_feathers`.
- Pools: one card and seasonal spreads draw from 80 ids (Astro's 78 + `la-foundre`, `le-consultant`). In Three pairs, the trump stage holds 24 (22 Majors + the two extras) and the Minor stage holds 56.
- Titles and numerals are the same as Part A's Medieval Feathers ones (the `app.deck.mf.*` keys and `deckNumeral`). XIII is untitled.
- Art: the 80 drawings on canvas boards A1–A3, unchanged. Each is the inner markup of an `<svg viewBox="0 0 160 200">` and uses only `g`, `path`, `circle`, `ellipse` and `rect`. Black lines `#06080F`, one gold planet `#E9B44C`/`#7A5710`, the quill `#7A5710`.
- Meanings: the 80 in the doc "Astro Marseille meanings: trumps and extras (draft)", in English and Chinese, with the same fields and house limits as the Astro set. Overrides use the key `marseille.<cardId>.<field>`.
- A change of deck counts from the next draw. One draw per spread per day whatever the deck; guests always draw the Astro deck. With the switch off, everyone draws the Astro deck, and `user.deck` is kept for when it's back on.
- Readers' sealed picks for a request stay on the Astro deck (§8.2).
- Expand only: migration 0022 works with the code before it. The old `start_draw` stays, so the Worker still running during the deploy can still start draws.
- Every new line of wording has English and 中文. Dates show as "01 Jan 2016".

## Changes from the spec, by design

- **Fingerprint unchanged (§8.3):** an Astro Marseille shuffle lists all 80 ids, so the existing fingerprint already proves which deck was shuffled. Verify shows the deck from `draw_session.deck` and the count from the order.
- **Switch in Site settings** next to the seasonal switches, not a Card library → Decks page, matching Part A §5.9. The art preview sits beside the switch.
- **Share images keep card names (§8.4, board B5):** share images draw no art for any deck today. Drawing card art there is a separate change for both decks.

## Review Focus

1. **Changing deck after today's draw:** no second free draw. Today keeps showing today's card in the deck it was drawn with, and the next day uses the new deck. (Task 5 test.)
2. **Switch turned off mid-draw:** a Marseille draw already started keeps its deck through pick and reveal; the next new draw is Astro's. (Task 5 test.)
3. **Old Worker during deploy:** after 0022, the 11-argument `start_draw` still starts a draw, with deck `astro`. (Task 4 test.)
4. **Trump pool positions:** in Three pairs, positions 0–23 are accepted on the trump stage and 24 is refused; 0–55 on the Minor stage. One card accepts 0–79. (Task 5 test.)
5. **Chinese reading of a Marseille card:** the French title, the Chinese Astro name and the Chinese Marseille meaning, with published `marseille.` overrides applied. (Task 3 and Task 8 tests.)

---

### Task 1: Deck model

**Files:** modify `packages/cards/src/decks.ts`, `packages/cards/src/index.ts`; test `packages/cards/test/cards.test.ts`.

**Interfaces:**
- Produces: `DRAW_DECKS = ["astro", "astro_marseille"] as const`; `type DrawDeckId`; `type CardDeck = DeckId | DrawDeckId`; `isMarseille(deck: CardDeck): boolean` (true for `medieval_feathers` and `astro_marseille`); `drawPools(deck: DrawDeckId): { all: readonly string[]; trumps: readonly string[]; minors: readonly string[] }`. `deckCards`, `inDeck` and `deckNumeral` take `CardDeck`. `mfTitleKey` and `mfHasTitle` stay as they are; both Marseille decks share them.

- [ ] **Failing tests:** `drawPools("astro_marseille")` has 80 / 24 / 56 ids and `drawPools("astro")` has 78 / 22 / 56; `deckNumeral("astro_marseille", getCard("justice")) === "VIII"`; `isMarseille("astro") === false`.
- [ ] Implement, run `pnpm --filter @astro/cards test`, commit `feat(cards): Astro Marseille deck and pools`.

### Task 2: The art

**Files:** create `packages/ui/src/marseille/art.ts` (generated, one `Record<string, string>` of 80 entries) and `packages/ui/src/marseille/index.ts`; add the subpath export `"./marseille"` in `packages/ui/package.json`; modify `packages/ui/src/CardFace.tsx`; test `packages/ui/test/marseille.test.ts`.

**Interfaces:**
- Produces: `marseilleArt: Readonly<Record<string, string>>` from `@astro/ui/marseille`. `CardFace` gets an optional `art?: string`: when set, it replaces the glyph `<path>` inside a `viewBox="0 0 160 200"` svg, at the glyph's size × 1.25 height.

- [ ] Extract the markup: for each board `project/MF-Art-Batch{1,2,3}.dc.html` on the canvas artifact, take each reveal-size card's inner `<svg>` markup and key it by card id, using the boards' `aria-label` → `CARDS`/`CARDS2`/`CARDS3` mapping. Write it to `art.ts` with a header comment "generated from canvas boards A1–A3; edit the boards, not this file".
- [ ] **Failing tests:**
  - The keys equal `deckCards("astro_marseille")`.
  - Every entry parses as XML inside `<svg>`, and uses only the tags `g`, `path`, `circle`, `ellipse`, `rect`.
  - Attributes are limited to `d`, `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `width`, `height`, `transform`, `fill`, `stroke`, `stroke-width`, `stroke-linecap`, `stroke-linejoin`, `stroke-opacity`.
  - There is no `on*`, `href` or `style` anywhere.
  - Each entry has exactly one `#E9B44C` fill.
- [ ] Render with `dangerouslySetInnerHTML` only from `marseilleArt`, with a comment that the strings are fixed code checked by this test and never user text.
- [ ] Run the tests. Then check the chunk: `pnpm --filter @astro/web build` shows `marseille` as its own chunk, under 30 KB gzipped. Commit `feat(ui): Astro Marseille line art`.

### Task 3: Marseille meanings

**Files:** create `packages/meanings/src/marseille/{index,majors,extras,wands,cups,swords,pentacles}.ts` and `packages/meanings/src/marseille/zh/{index,…}.ts`; add the exports `"./marseille"` and `"./marseille/zh"`; modify `packages/meanings/src/fields.ts`; tests `packages/meanings/test/marseille.test.ts`, `marseille-zh.test.ts`.

**Interfaces:**
- Produces: `marseilleMeanings: readonly Meaning[]` and `marseilleMeaning(cardId: string): Meaning` from `@astro/meanings/marseille`; `marseilleMeaningIn(cardId, "zh")` from `@astro/meanings/marseille/zh`.
- `applyOverrides(m, overrides, prefix = "")` reads `overrides[\`${prefix}${m.cardId}.${field}\`]`. Marseille uses the prefix `"marseille."`.

- [ ] Port the 80 cards from the doc, in English and Chinese. Use the existing helpers: `major()` (with `asTheme`) for the 22 trumps and the two extras, `minor()` (with `asClarifier`) for the 56.
- [ ] **Failing tests:** reuse the Astro set's checks over the Marseille set:
  - The ids equal `deckCards("astro_marseille")`.
  - Summaries are 4–14 words; upright bodies are 2–3 paragraphs and 110–220 words; reversed bodies are 2 paragraphs and 80–170 words.
  - The banned-words check passes.
  - Chinese has the same fields and paragraph counts as English, within the editor's limits, with no Latin letters.
  - `applyOverrides(marseilleMeaning("justice"), { "marseille.justice.upright.summary": "X" }, "marseille.").upright.summary === "X"`, and the same override without the prefix has no effect.
- [ ] Where a doc entry fails a length check, lengthen it in the same voice, as was done for the extras in Part A. List every card changed in the commit message, for the owner to review. Commit `feat(meanings): Astro Marseille meaning set`.

### Task 4: Data (migration 0022)

**Files:** `packages/db/src/schema.ts`; generate `packages/db/migrations/0022_astro_marseille.sql` with drizzle-kit, then add the function by hand; test `packages/db/test/astro-marseille.db.test.ts`.

- [ ] **Failing tests:**
  - `user.deck` defaults to `astro` and accepts only `astro` and `astro_marseille`.
  - `draw_session_deck_check` allows `astro_marseille` only when `source = 'sealed'`, `medieval_feathers` only on `own_deck`/`reader_deck`, and `astro` anywhere.
  - The 12-argument `start_draw(…, p_deck text)` stores the deck.
  - The old 11-argument `start_draw` still works and stores `astro`.
- [ ] Schema: add `deck` on `user` (text, not null, default `astro`, with a check), and replace the `draw_session` deck check.
- [ ] Migration: add a new `start_draw` overload with a trailing `p_deck text`. Copy 0008's body and add `deck` to the `draw_session` insert. Keep the old function unchanged.
- [ ] No grants are needed (`astro_web` has table-wide rights). Run `pnpm db:test`, commit `feat(db): Astro Marseille deck columns`.

### Task 5: Draw service and API

**Files:**
- `packages/app-core/src/draw/service.ts`: `STAGES` becomes `stagesFor(spread, deck)`; `startDraw`, `startSeason`, `newDecks`, `planOf`.
- Create `packages/app-core/src/deck-choice.ts`.
- `packages/app-core/src/paid/checkout.ts` (the AI paid draw).
- `packages/server/src/settings.ts`: the setting `astro_marseille`, `z.boolean()`, default `false`, `settings.edit`.
- `packages/app-core/src/account.ts`: `setDeck`.
- `apps/api/src/routes/{draw,ask,season,reads,writes}.ts`.
- Tests: `apps/api/test/astro-marseille.db.test.ts`.

**Interfaces:**
- Consumes: `drawPools` (Task 1), the 12-argument `start_draw` (Task 4).
- Produces:
  - `drawDeckFor(db, userId: string | null): Promise<DrawDeckId>`, which returns `astro` for guests or when the switch is off. It reads the setting and `user.deck` together.
  - `setDeck(db, userId, deck: DrawDeckId)`, refused with `409 deck_off` while the switch is off.
  - `GET /api/account` returns `deck` and `deckOffered`; `PUT /api/account/deck` takes `{ deck }` validated by zod `z.enum(DRAW_DECKS)`.
  - `GET /today` returns `deck`.
  - `Reading.deck` widens to `CardDeck`.
  - Pick bodies allow positions up to `79` in `draw.ts`, `ask.ts` and `desk.ts`. The service still checks each position against the stage's real size.

- [ ] **Failing tests (api db):**
  - With the switch on and the deck chosen, a one-card draw has 80 cards; Three pairs has 24 + 56; a seasonal spread has 80. The Verify data has an order of 80 that matches its fingerprint.
  - Positions: trump stage 23 is accepted and 24 refused; one card 79 is accepted.
  - The deck changes after today's one-card draw: starting again returns `daily_limit` with today's session, and that session still says `astro`.
  - The switch goes off between start and pick: pick completes and the reading says `astro_marseille`; the next start is `astro`.
  - Guests get `astro`, and `PUT /api/account/deck` refuses them.
  - `setDeck` is refused with the switch off, and a forged deck id gets 400.
  - A paid AI reading paid with the deck chosen gets 80/24/56 pools.
  - A reader's sealed pick stays `astro`.
- [ ] Implement. `startDraw` gets the deck from `drawDeckFor` in parallel with `getSettings`, shuffles `stagesFor(spread, deck)` and calls the 12-argument `start_draw`.
- [ ] Run `pnpm db:test` and `pnpm --filter @astro/api test:cpu`, then commit `feat(draw): draw from Astro Marseille`.

### Task 6: Portal

**Files:**
- `apps/admin/app/(portal)/settings/…`: the switch and a preview of three cards (La Justice, Trois de Coupes, Roi de Deniers) using `CardFace` with `marseilleArt`.
- `apps/admin/lib/text.ts`: `entryFor` and `cardScreen` take a deck.
- `apps/admin/components/cards/CardsClient.tsx`: an Astro / Astro Marseille switch above the card list.
- Tests: `apps/admin/test/*.db.test.ts` next to the settings and text tests.

**Interfaces:**
- Consumes: `marseilleMeaning`, `marseilleMeaningIn`, and `applyOverrides` with a prefix (Task 3).
- `entryFor("marseille.justice.upright.summary")` returns a `meanings` entry whose default is the Marseille text.
- `cardScreen(db, cardId, locale, deck: "astro" | "astro_marseille" = "astro")`.

- [ ] **Failing tests:**
  - Saving the switch writes an audit entry, and only roles with `settings.edit` can save it.
  - A `marseille.` draft saves, previews and publishes, and an unknown `marseille.nope.upright.summary` is refused.
  - The Astro Marseille card list has 80 cards, with the extras among the Majors.
- [ ] Implement, commit `feat(portal): offer Astro Marseille and edit its meanings`.

### Task 7: AI readings

**Files:** `packages/app-core/src/paid/cards.ts`; test in `apps/api/test/astro-marseille.db.test.ts` (or `reader-draw.db.test.ts` for the reader case).

- [ ] **Failing tests:**
  - For an `astro_marseille` draw, `drawnCards` gives each card the Marseille meaning (with published `marseille.` overrides), the deck title as its alias (as Part A does for Medieval Feathers), and no Medieval Feathers deck line.
  - For a `medieval_feathers` draw, the meanings are now the Marseille ones.
  - An `astro` draw is unchanged.
- [ ] Implement: `isMarseille(deck)` chooses the meaning set and the `"marseille."` prefix. The Medieval Feathers line stays only for `medieval_feathers`. Commit `feat(ai): Marseille meanings in AI readings`.

### Task 8: Web screens and wording

**Files:**
- `packages/copy/src/app.ts` and `zh/app-9.ts`.
- Create `apps/web/src/marseille.ts`, which loads `@astro/ui/marseille`, `@astro/meanings/marseille` and its `zh` on demand, like `chinese.ts`.
- `apps/web/src/meaning.ts`: `useMeaning(deck?)`.
- `apps/app/lib/deck.ts`: `deckFace` takes a `CardDeck` and returns `art` for `astro_marseille`.
- Routes: `Account`, `Today`, `Draw` (fan wording), `Reading`, `SeasonReading`, `Verify`, `Journal`.
- `apps/app/components/DeckTag.tsx`.
- Tests: `apps/app/test/deck.test.ts`, `packages/copy` tests, and the e2e test `e2e/astro-marseille.spec.ts`.

**Interfaces:**
- `useMarseille(enabled: boolean): { art; meanings } | null`. It is null until the chunk loads, and pages show their existing loading state meanwhile. `enabled` is `isMarseille(reading.deck)`, so logged Medieval Feathers draws also get the Marseille meanings (§8.4); only `astro_marseille` gets the art.
- `deckFace(t, deck, id)` adds `art` when `deck === "astro_marseille"`.

- [ ] Wording keys (group "Astro Marseille", English / 中文):

  | Key | English | 中文 |
  |---|---|---|
  | `app.deck.am.name` | Astro Marseille | Astro Marseille |
  | `app.deck.am.account_title` | Your deck | 你的牌组 |
  | `app.deck.am.account_note` | Used for your daily card, Three pairs, seasonal spreads and AI readings, from your next draw. | 用于每日一牌、三组配对、节令牌阵和 AI 解读，从下一次抽牌开始。 |
  | `app.deck.am.astro_detail` | 78 cards · Astro's own art | 78 张 · Astro 原创画面 |
  | `app.deck.am.marseille_detail` | 80 cards · Marseille order · line art | 80 张 · 马赛顺序 · 线描画面 |
  | `app.deck.am.saved` | Saved. Your next draw uses {deck}. | 已保存。下一次抽牌将使用{deck}。 |
  | `app.deck.am.change` | Change deck | 更换牌组 |
  | `app.deck.am.today_one_sub` | One card from the full deck of 80 | 从完整的 80 张牌中抽一张 |
  | `app.deck.am.fan_one` | Shuffled deck, 80 cards face down | 洗好的牌，80 张背面朝上 |
  | `app.deck.am.trumps_label` | Trumps · 24 cards | 大牌 · 24 张 |
  | `app.deck.am.season_note` | One deck of 80, shuffled before you chose. You can check it after the reading. | 一副 80 张的牌，在你选牌前已洗好。读完后可以核对。 |

  Add "Astro" and "Marseille" to the Chinese test's allowed words.
- [ ] **Failing tests:**
  - `deckFace(t, "astro_marseille", "justice")` gives `{ numeral: "VIII", title: "La Justice", art }`, and `deckFace(t, "astro", …)` gives undefined.
  - `useMeaning("astro_marseille")` and `useMeaning("medieval_feathers")` return the Marseille text with `marseille.` overrides; `useMeaning("astro")` is unchanged.
  - e2e, with a fresh account that hasn't drawn today: choose Astro Marseille in Account; the one-card draw shows 80 face down; the reveal shows the line art, "VIII · La Justice" style numerals and the Marseille meaning; Verify says Astro Marseille · 80 cards.
- [ ] Screens:
  - Account → Your deck, shown only when `deckOffered` (board F1).
  - Today: the deck tag and Change deck link, and the 80-card wording (B1).
  - Fan and stage labels (B2).
  - Reveal and reading faces with `art` (B3, B4).
  - Verify label, and the Journal tag "Astro Marseille".
- [ ] Run lint, typecheck, `pnpm test`, `pnpm db:test`, `pnpm build`, `test:cpu`, `pnpm e2e`. Commit `feat(web): choose and read Astro Marseille`.

### Task 9: Docs and release

**Files:** `docs/DEPLOYMENT.md` (§32), the spec (§8.9 "As built"), `docs/superpowers/plans/README.md`.

- [ ] Write §32 in the §31 style.
  - Nothing to do before merge.
  - After merge:
    1. Card library → Astro Marseille: read the meanings.
    2. Site settings: switch Astro Marseille on.
    3. Account: choose it.
    4. Next day: draw and verify.
  - Workers Free check: `/api/draw/start` CPU stays under 10 ms.
- [ ] Write the spec notes: the three changes above, and any meanings lengthened in Task 3.
- [ ] Open the PR with the checks that were run and the ones that were not.
