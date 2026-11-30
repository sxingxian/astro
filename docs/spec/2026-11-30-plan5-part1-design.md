# Plan 5 Part 1: your own deck, and sharing a draw

Status: draft for the owner's approval, 30 Nov 2026 (updated after the owner's review: multiple AI readings per own-deck draw, up to 10 a day; Share… always shown). Mockups: canvas page "Plan 5 · Own deck and sharing (30 Nov)", screens S1–S4 (sharing) and U1–U3 (own deck), https://claude.ai/artifact/BFRgaSVWbDGULjyxKX9gC9#page-p5.

## 1. Intent

Plan 5 is about growth. The owner's goals, in order: more people coming back every day, more paid readings, more people trying Astro. Part 1 serves all three:

- **Own deck:** people who own a physical tarot deck can log what they drew and keep it in their Journal. That gives them a reason to open Astro every day, even on days they use their own cards.
- **Paid AI reading of an own-deck draw:** they can pay for an AI reading of those cards, at the same price as any AI reading.
- **Sharing:** any draw can be shared as an image, and the image invites the people who see it to draw their own free card.

Later parts: Part 2 trust (free-forever promise, private reading mode, data export, privacy-safe counts); Part 3 better readings ("Challenge this reading", verified reader reviews); Part 4 Simplified Chinese and seasonal spreads.

## 2. Goals, non-goals, anti-goals

**Goals**

- Anyone with an account can log a draw from their own deck: One card, or Three pairs (a Major then a Minor for each of Past, Present, Future), each card upright or reversed, with an optional question and notes.
- A logged draw lives in the Journal, labelled "From my own deck". It feeds Patterns. It does **not** use up the free daily draw (owner, 30 Nov: Option B).
- A logged draw shows Astro's meaning for each card and the person's notes, free.
- From a logged draw, the person can pay for an AI reading of their question with those cards. It costs the same as an AI reading in Ask for that spread and currency, and it is written, checked and refunded exactly like one (owner, 30 Nov).
- Every draw can be shared as an image: Astro's daily draws (one card and three pairs), own-deck draws, and paid readings (AI or reader).
- The share image is private by default: cards, positions, date and the Astro name. The question and a line from the reading are each included only when ticked.
- The image invites people to try Astro ("Draw your own card, free" and the app's address).

**Non-goals**

- No share links, landing pages for shared draws, or server copies of images.
- No editing an own-deck draw's cards after saving (delete and log again instead, while no AI reading is attached).
- No real-reader reading of an own-deck draw (readers already have their own-deck flow for requests).
- No 7-day check-ins for own-deck draws (they stay on daily draws only).
- No card art: faces stay as the placeholder style until the card art source is decided.

**Anti-goals** (would make this a failure even if it works)

- A share image that shows the question or reading text without the person ticking it.
- Anything uploaded or tracked when someone shares.
- A free AI reading through the own-deck path, which would undercut paid readings.
- An own-deck draw passed off as a checkable shuffle.

## 3. Constraints

- Cloudflare Workers Free: 10 ms CPU per request. Nothing new may run per landing visit.
- Neon Postgres via the existing Drizzle schema; one new migration (0014).
- Security first: every new route needs a signed-in account, checks ownership, validates every field, and is rate limited.
- Instructions to the owner are browser-only; the database update runs in astro-api's Cloudflare build.
- Wording is editable in Portal → Text (new keys in the app catalogue). Dates show as "01 Jan 2016".
- Consistent with the existing app: same card chooser as the reader log, same reading layout, same Ask payment flow.

## 4. Approaches considered (owner chose A and 1, 30 Nov)

**Storing own-deck draws**

- **A. A new kind of draw in `draw_session` (chosen).** Daily draws, paid readings' cards and readers' own-deck picks already live there with their cards in `draw_deck`. The Journal, Patterns and the AI pipeline read from it, and the daily once-a-day index covers only `kind = 'daily'`. Readers' own-deck draws already use this shape (`source = 'reader_deck'`, decks holding only the drawn cards, picks 0..n), so the same helper serves both.
- **B. A separate table like the reader log.** Isolated, but the Journal, Patterns and the AI pipeline would each have to read two places. Rejected: more code and more places to drift.

**Making the share image**

- **1. Drawn on the phone with the canvas 2D API (chosen).** No new dependency, identical on every phone, works offline, no server cost.
- **2. A DOM-to-image library.** Faster to style, but adds weight and is unreliable with web fonts and gradients on iOS Safari.
- **3. Rendered on the server.** Doesn't fit the 10 ms CPU limit. Ruled out.

## 5. How it works

### 5.1 Data

Migration 0014:

- `draw_session.kind` gains `'own'`; `draw_session.source` gains `'own_deck'`. Check constraints widened to match.
- `draw_session.question text` (nullable; only for `kind = 'own'`; at most 280 characters, checked in the database and the app).
- An index for counting a person's own-deck draws per day: `(user_id, local_day) where kind = 'own'`.
- `paid_reading`: an own-deck draw can have any number of AI readings (owner, 30 Nov), so `draw_session_id` is not unique for them. Each paid AI reading of an own-deck draw links to that draw.
- A new setting, own-deck AI readings per person per day: default 10, editable in Portal → Pricing (0 to 50), counted like the existing per-person limit (refunded readings don't count).
- Grants: astro_web gets only what the new columns need; nothing new for astro_admin beyond what Orders already reads.

Cards are stored the way readers' own-deck draws are: one `draw_deck` row per stage (`single`, or `majors` and `minors`), `order` = the cards drawn in position order, `orientations` to match, `picks` = 0..n, a salt and fingerprint computed as today (kept so existing code paths don't need a special case; never shown for an own-deck draw).

Notes use the existing `reading_note` table.

### 5.2 Logging a draw (screens U1, U2)

- Entry points: a "Log a draw from my own deck" button at the top of the Journal and a small link on Today (under today's draw, for signed-in accounts). Guests see the existing sign-up prompt.
- Spread: One card, or Three pairs. Three pairs is three Majors (top row) and three Minors (bottom row), matching Astro's three-pair spread.
- Each space opens the reader log's card chooser (search, suit tabs, upright or reversed). The chooser only offers the right arcana for the space (Major spaces: Majors; Minor spaces: Minors; One card: all 78). A card already used in this draw can't be chosen again.
- Question (optional, 280 characters) and notes (optional, existing note limit).
- "Save to my Journal" saves the draw with `kind = 'own'`, `source = 'own_deck'`, `status = 'complete'`, today's local day in the person's time zone.
- Limit: 20 own-deck draws per account per local day (my call; see §9). The 21st gets a clear message.
- The saved draw (U2) shows the "From my own deck" label and date, the question, the cards, then: the Ask AI box, "Share this draw", the person's notes (editable), and Astro's meaning for each card from the published card meanings. The footer says Astro can't check the shuffle.
- Delete: an own-deck draw can be deleted while no AI reading is attached or in progress (a refunded one doesn't count). Once it has a delivered AI reading, it stays.
- Journal: own-deck draws appear in date order with the label, and the Journal filter gains "Own deck". The "Paid" filter shows every draw with a paid reading, so an own-deck draw with an AI reading appears under both. A draw marked private stays out of Patterns, as today.
- Patterns: own-deck draws count, through the existing query (it already reads every complete draw that isn't private).

### 5.3 Paid AI reading of an own-deck draw (screen U3)

- "Ask AI · [price]" on the draw opens U3: the cards (fixed), the question (prefilled from the draw, editable, required, 280 characters), the price for that spread in the person's currency, and Pay.
- Checkout is the existing AI checkout (`kind = 'ai'`) with the own-deck draw attached: the paid reading's `draw_session_id` is the own-deck draw. It is refused unless the draw is the person's own, complete and `kind = 'own'`.
- A person can ask as many times as they pay for, on the same draw or different ones, up to 10 own-deck AI readings a day (owner, 30 Nov; the setting above). The 11th is refused with a clear message before payment.
- On the draw, each AI reading appears under the cards, newest first, with its question.
- After payment the cards are already there, so the reading goes straight to writing (no picking step). Everything after that is unchanged: one writer, two checkers, one revision, automatic full refund if it still fails or no service can complete it.
- The writer's prompt says the cards were drawn by the person from their own deck (as readers' own-deck readings already do). The reading page shows "From my own deck" instead of the shuffle check.
- Prices, Stripe test/live mode, refunds, emails and Orders in the portal are unchanged; Orders shows the reading as an AI reading with an "Own deck" note.

### 5.4 Sharing a draw (screens S1–S4)

- A "Share this draw" button sits under the cards on: the daily reading (one card and three pairs), an own-deck draw, and a delivered paid reading (AI or reader).
- It opens a sheet (S2) with a live preview, a shape choice and two ticks:
  - Shape: **Story** (1080 × 1920) or **Square** (1080 × 1080). Default Story on phones, Square on desktop.
  - "Include my question" (off by default; shown only when the draw has a question).
  - "Include a line from the reading" (off by default): for daily draws the first sentence of each position's meaning; for paid readings the first sentence of the reading's opening part. Shown only when there is text.
  - "Save image" and "Share…", both always shown (owner, 30 Nov).
- The image is drawn with the canvas 2D API in the browser:
  - Astro mark and name at the top; a label ("Today's card", "Three pairs", "From my own deck", "AI reading" or "Read by a real reader") with the date.
  - The cards in position, reversed cards turned upside down, card names under them.
  - The question and reading line only if ticked, wrapped and cut to fit with an ellipsis.
  - At the bottom: "A fair shuffle you can check" for Astro's own shuffles only (never for own-deck draws), then "Draw your own card, free" and the app's address.
  - Fonts: the app's existing fonts, loaded before drawing so the first image isn't in a fallback font.
- Share…, in this order of what the browser supports:
  1. It can share files (`navigator.canShare({ files })`, most phones): the phone's own share menu opens with the PNG.
  2. It can copy images (`navigator.clipboard.write` with an image, most desktop browsers): the image is copied and the sheet says "Image copied. Paste it into a post or chat."
  3. Neither: the PNG downloads and the sheet says "Saved. Attach it to a post or chat."
- Save image always downloads the PNG.
- The image is rendered as soon as the sheet opens and again whenever a choice changes, so the Share tap calls `navigator.share` straight away (iOS refuses a share that isn't directly inside the tap).
- Nothing is sent to the server: no upload, no link, no count. File name: `astro-<date>.png`.
- The sheet works with the keyboard and screen readers (a real dialog, labelled controls, focus returned on close). Reduced motion: no sheet animation.
- Card art: until real art exists, faces are drawn in the placeholder style (name, numeral). When art arrives it must be served from the app's own address so the canvas isn't blocked from exporting.

### 5.5 Desktop

Same screens in the existing desktop layout: logging a draw and the saved draw use the two-column reading layout; the share sheet is a centred dialog.

### 5.6 Wording

All new text is in the app catalogue, editable in Portal → Text, including the share image's lines ("Draw your own card, free", the labels). The app's address on the image comes from the app's configured address, not the catalogue.

## 6. Setup in the browser

Nothing to set up. The database update runs in astro-api's build. A short DEPLOYMENT.md section lists the checks after the merge: log a draw, see it in the Journal and Patterns, ask AI in Stripe test mode, share an image on a phone.

## 7. Testing

- Database: the new kind and source, the question limit, the one-live-AI-reading index (a refunded reading frees it), grants.
- API: log a draw (valid spreads; wrong arcana for a space, duplicate cards, unknown cards, too-long question and hidden characters refused), the 20-a-day limit, ownership on read, notes, delete (refused with an AI reading attached), Journal filter, Patterns counting, the free daily draw still available after logging.
- Paid: checkout for an own-deck draw (refused for someone else's draw, an incomplete draw or a daily draw), a second and third reading on the same draw, the 10-a-day limit (refunded ones don't count), straight to writing after payment, prompt includes the own-deck note.
- Share: the image builder as pure functions (layout, text wrapping and cutting, which lines appear for each tick), and a browser test that opens the sheet, checks both ticks start off, saves a PNG of the right size, and checks Share… falls back to copying or saving where file sharing isn't available.
- Browser tests at 360 and 1280 px for U1–U3 and the sheet; the CPU check script covers the new routes.

## 8. Left to the builder

- Route names and payload shapes, following the existing `/api/...` patterns.
- How the share image code is split (layout as pure functions, drawing in a thin component).
- Exact sizes and spacing in the image, within the mockups' look.
- Whether the "line from the reading" for a reader's reading comes from its first part or first sentence, as long as it is the start of the reading.

## 9. My calls for the owner to check

- Up to 20 own-deck draws a day per account, to stop misuse.
- Own-deck draws use the same two spreads as Astro's, so Patterns and the AI reading work the same.
- Cards can't be edited after saving; delete and log again (only while no AI reading is attached).
- Own-deck draws get no 7-day check-in.
- Share defaults to Story on phones and Square on desktop.
- The 10-a-day limit is its own setting, separate from the limit on AI readings in Ask, so neither eats into the other.
- Where the browser can't share files, Share… copies the image, or saves it if copying isn't possible.
