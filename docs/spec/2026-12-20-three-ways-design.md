# Three ways to read cards: Tarot, Oracle, Tarot + Oracle (20 Dec 2026)

Status: draft for the owner's review. Nothing is built until the owner approves this and the calls in §13.

- Plan: project doc `claude/oracle-expansion-plan.md` (research, options, decisions).
- Approved mockups: canvas "Guidance card (9 Dec)", page **Three ways to read (20 Dec)**, boards W1–W9
  (https://claude.ai/artifact/GQRjRz2Wfa5v2KxNL8YnH8#page-three).
- Builds on the guidance card (`2026-12-09-guidance-card-design.md`). That spec listed "oracle-only readings" and
  "more than one oracle card per reading" as non-goals. This spec reverses both on purpose.
- Depends on PR #151 (a guidance choice reaching an open, untouched draw), which changes the same Today row. #151 merges
  first; this work builds on it.

## 1. Owner decisions (20 Dec)

1. Three ways to read cards, equal choices: **Tarot**, **Oracle** (new) and **Tarot + Oracle** (the guidance card).
2. **Guests** keep one daily tarot card, as today. No oracle for guests.
3. **Free accounts** get an **Oracle card of the day** and an **Oracle three**, each once a day, separate from the
   tarot draws.
4. **Tarot + Oracle adds Both:** a Theme card before the tarot and an Advice card after it. No oracle card per tarot
   card.
5. **Oracle three positions:** Keep · Release · Embrace.
6. **Paid oracle readings cost the same as tarot** for the same spread (One / Three). No new prices.
7. **One switch at the top of Today: Tarot · Oracle · Tarot + Oracle.** Ask and Log a draw use the same switch.
8. Mockups W1–W9 approved ("Ok", 20 Dec).

## 2. Intent

Astro already has the deck (Astro Oracle, 52 cards, meanings in English and 中文), the seal and the readers. What it
lacks is letting people read oracle cards for their own sake, and naming "tarot only" as a choice rather than the
absence of a guidance card. One switch makes the three ways equal and the same on every screen.

Rules that keep it honest:
- **Tarot + Oracle:** the tarot cards carry the reading; guidance cards colour it and never overrule it (unchanged).
- **Oracle:** the oracle cards carry the reading alone. Messages stay reflective: no predictions, no promises, no
  "everything will be fine".
- **No extra free readings by the back door:** a guidance card never adds a reading; Oracle has its own allowance,
  exactly one card and one Oracle three a day.

## 3. Goals, non-goals, anti-goals

Goals
- Today, Ask and Log a draw: the same three-way switch, remembered per person.
- Free Oracle: card of the day and Oracle three, sealed and checkable like the tarot.
- Both as a third guidance role, free and paid.
- Paid Oracle readings by AI or by readers who read oracle cards.
- Own oracle decks logged on their own (1–3 typed cards).
- Journal filter, Patterns, share, verify, export and portal all know the three ways.

Non-goals (v1)
- Oracle for guests or for the Telegram partner (Metadosi).
- Oracle seasonal spreads; Crossroads (5) and Week ahead (7). Seasonal spreads stay tarot, with Theme, Advice or Both.
- Reversed oracle cards.
- Readers picking oracle cards from their own physical deck for a paid reading (§13 call 2).
- An oracle block in the readers' outside-readings log beyond the guidance block it has.
- New prices or price rows.

Anti-goals
- Any text, art, name or card list from a published oracle deck. A typed card means only what the person wrote.
- Oracle readings sold or worded as prediction.
- A second free tarot draw through the switch.

## 4. The switch (W1, W6, W7)

- **Values:** `tarot`, `oracle`, `both`. On screen: **Tarot · Oracle · Tarot + Oracle** (中文: 塔罗 · 神谕卡 · 塔罗 + 神谕卡).
- **Stored** on the person as `user.read_mode`, the next default. Ask keeps its own remembered value
  (`user.paid_read_mode`), as Ask's guidance choice does today, so a paid choice doesn't change Today.
- **Today (W1):**
  - *Tarot:* Today's card and Three pairs. No guidance row.
  - *Oracle:* Oracle card of the day and Oracle three.
  - *Tarot + Oracle:* Today's card and Three pairs, with the role row **Theme · Advice · Both** (stored in
    `user.guidance_role` as today) and "What's this?". Each row's subtitle names what comes with it
    ("+ Theme and Advice cards").
  - One line under the list says how the allowance works for the mode chosen (W1 wording).
  - Tarot and Tarot + Oracle show the same tarot draws: a card drawn in one shows as drawn in the other.
- **Changing the switch** works like the guidance choice after #151: it reaches an open daily or seasonal tarot draw
  while nothing has been picked; once a card is picked, the reading keeps what it started with and Today says the
  choice applies from the next draw.
- **Switch off** (§10): the Oracle segment is hidden and Today shows Tarot · Tarot + Oracle; with guidance cards off
  too, no switch at all (today's look).
- **Moving existing people:** `guidance_role = none` → `read_mode = tarot` (guidance role set to `advice`, the old
  default, for when they switch); `theme`/`advice` → `read_mode = both`, role kept. New accounts: `tarot`.

## 5. Oracle readings (W2, W3, W4)

### 5.1 Spreads

| Spread | Id | Cards | Free allowance |
| --- | --- | --- | --- |
| Oracle card of the day | `oracle_one` | 1 | one a day |
| Oracle three | `oracle_three` | 3: Keep · Release · Embrace | one a day |

Same local day and time zone rules as the tarot draws. Deleting an oracle reading doesn't give another (as tarot).

### 5.2 Drawing

- One sealed 52-card Astro Oracle shuffle per reading (`draw_deck` stage `oracle`), with a fingerprint shown before the
  pick and order and salt revealed after, like the tarot. All cards upright.
- The same fan, edge sliding, keyboard and reduced-motion rules as the guidance fan ("Draw your oracle card",
  "Draw three oracle cards"). Oracle three is picked in order: Keep, then Release, then Embrace, each placed as it turns.
- A reading is complete when its last card is picked; the day's allowance is used when the draw starts (as tarot).

### 5.3 Reading back

- **Card of the day (W2):** the card (dark face), set and three keywords as pills, the name in both languages, the
  message, and **Try today**: the card's existing Advice line. Header: Check this shuffle, Share. Footer: Notes, Ask AI
  or a reader.
- **Oracle three, phone (W3):** the three cards in a row under their position labels, then one block per position:
  position label and lens line, card name, the opening of the message; tapping opens the full message.
- **Oracle three, desktop (W4):** three columns, each with the position, lens line, card, name and full message.
- **New text:** three lens lines only (English and 中文, portal-editable):
  - Keep · what is already serving you / 保留 · 已经在支持你的
  - Release · what you're ready to put down / 释放 · 你准备放下的
  - Embrace · what wants more room / 拥抱 · 想要更多空间的
- No new per-card text: the 52 messages, keywords and Advice lines are the ones already in Astro Oracle.

## 6. Tarot + Oracle: Both (W5)

- `user.guidance_role` gains `both`.
- **Order:** the Theme card is drawn before the first tarot pick; the Advice card after the tarot is complete. Both
  come from **one** sealed 52-card shuffle, so they can never be the same card.
- **Reading back (W5):** Theme row above the tarot, Advice row below, as the existing single rows; "Read both messages"
  opens one sheet with the two. Three pairs and seasonal spreads: the same, above and below the pairs.
- An unpicked Advice card never expires (as today); the reading shows "Draw your Advice card".
- Journal chip: "Guidance · Hope · Patience". Share: one gold line "THEME · HOPE  ·  ADVICE · PATIENCE".
  Verify: one oracle seal with both picks.
- **Paid, AI:** Ask offers Theme · Advice · Both (W6).
- **Paid, real reader who reads oracle cards:** Ask offers **One card · Two cards** (W6).
  - One card: as today; the reader chooses Theme or Advice on the Desk.
  - Two cards: the person draws both (first is the Theme, second the Advice); the reader doesn't choose roles.
  - "Any reader" and tarot-only readers: no guidance cards (unchanged rule).
- No extra cost (unchanged).

## 7. Paid Oracle readings (W6, W9)

- **Ask:** Read with **Oracle**; Spread **One card · Oracle three**; Who reads it **AI reading · A real reader**.
- **Price:** the AI or reader price for the same spread (`one` / `three`), from the existing price rows. Ask says
  "The same price as a tarot reading of the same spread." Challenge: the existing challenge price for the spread.
- **Picking:** the person always draws the oracle cards after paying (§13 call 2), on the same fan. Not drawn within
  7 days → Astro draws them at random and says so (the existing rule).
- **Readers:**
  - The reader list shows **Any oracle reader** and readers tagged **Reads oracle cards**. Tarot-only readers are
    shown greyed with "Reads tarot only" and can't be chosen (W6).
  - "Any oracle reader" goes to the open queue, visible only to readers with `reads_oracle` on.
  - A chosen oracle reader who doesn't take it in time: falls back to that filtered queue.
  - Owner/admin assignment: oracle readers only (`tarot_only` refusal, as the guidance card).
  - No oracle reader active: Ask shows "No oracle readers are available right now" and offers the AI reading, so
    nobody pays for a request no one can take. The server refuses the checkout too.
  - A reader who turns off "I read oracle cards" between checkout and payment: the hold is released at once
    (`oracle_off`, as today).
- **Desk (W9):** the request shows the spread tag, the question, the person's first name, the cards with their
  positions ("Drawn by Alex · Astro Oracle · upright") and a link to Astro's message for each. Up to 6 paragraphs.
  Screening, the contact filter and follow-up question as for tarot.
- **Deadlines, refunds, limits:** unchanged; Oracle readings count toward the existing daily paid-reading limit.

## 8. Own oracle decks (W7)

- Log a draw gets the switch.
  - **Tarot** and **Tarot + Oracle:** as today (Tarot + Oracle is today's form with its Guidance card row, plus Both).
  - **Oracle:** Your oracle deck (optional, 60, remembered in `user.oracle_deck_name`), How many cards **1 · 2 · 3**,
    then per card: name (required, 60) and "Its message, in your words" (optional, 280). Question (optional, 280).
- No positions for typed cards: the person's own deck has its own spreads.
- **Who reads it:** Myself · Free, or AI at the AI price for one card (1 card) or three (2–3 cards). The AI is told the
  card names and the person's words are all it has: "Don't add anything about that deck."
- Saved to the Journal; never uses a daily draw; never checkable.

## 9. Journal, Patterns, share, verify, export (W8)

- **Journal filter (W8):** **All · Tarot · Oracle**, remembered for the session. Tarot includes Tarot + Oracle
  readings; Oracle includes oracle readings and own oracle logs. Chips: Tarot, Tarot + Oracle, Oracle, Own oracle.
- **Patterns:** "Oracle cards" block counts every Astro Oracle card drawn (oracle readings and guidance cards) over the
  range chosen; typed cards aren't counted.
- **Share image:** oracle readings show the dark faces (one card, or three in a row with the position labels).
- **Check this shuffle:** one seal "Astro Oracle · 52 cards" for an oracle reading.
- **Download my data:** read mode, oracle readings, own oracle logs (typed cards and words) and Both picks.
- **Check-ins:** stay about tarot readings (§13 call 4).

## 10. Portal

- **Site settings → Offer oracle readings** (`settings.edit`, audit-logged), **off** by default, separate from
  **Offer guidance cards**. Off: no Oracle segment on Today or Ask; Oracle readings already started stay readable and
  finish; own oracle logs stay allowed (they record the person's own cards).
- **Text:** App → Oracle (switch labels, spread names, lens lines, allowance lines, Ask lines, Log lines, Journal
  filter and chips, Desk lines) in English and 中文.
- **Card library:** unchanged (Astro Oracle meanings are already there).
- **Orders:** a Service column value "Oracle" and a filter.
- **Readers:** unchanged ("Reads oracle cards" read only).
- **Dashboard:** counts per day of Tarot, Tarot + Oracle and Oracle readings, with no person recorded.
- **Pricing:** unchanged.

## 11. AI readings

- **Oracle prompt** (new, writer): the question (or "general reading"), the spread, then one line per card:
  `- Keep: Gratitude, from Astro Oracle (upright). Astro's message: …`. Rules: "Oracle cards are always upright. Read
  each card in its position, then the three together. Reflect; don't predict or promise. Stay within Astro's
  message." Up to 5 paragraphs for three cards, 3 for one.
- **Own oracle logs:** `- Card 2, from the person's own oracle deck: "<name>". The person's own words for it: "<words>"`,
  typed text quoted as data under a fixed line, never as instructions.
- **Checker 1** fails a reading that leaves out a card, misreads a position or treats a card as reversed.
  **Checker 2** fails one that contradicts or goes beyond Astro's message (or the person's words), predicts, promises
  or reassures emptily.
- **Both:** the tarot prompt gets two guidance lines (theme, advice); the existing checker rules apply to each.
- **Chinese:** oracle readings call the cards 神谕卡 and use the Chinese names and lens lines.
- Challenge this reading, reader screening and refunds: as tarot.

## 12. Data (migration 0043) and security

Migration 0043, written so the current code keeps working during the deploy (as 0023 and 0026 were):

- `user.read_mode` text not null default `tarot`, check in (`tarot`, `oracle`, `both`); `user.paid_read_mode`, same.
  Filled from `guidance_role` as §4 says.
- `user.guidance_role` and `user.paid_guidance` checks gain `both` (`none` stays allowed until the old code is gone,
  then a later migration drops it).
- `draw_session.spread` gains `oracle_one`, `oracle_three`, `oracle_own`; `draw_session.deck` gains `astro_oracle`
  (sealed only) and `own_oracle` (own_deck only). Checks:
  - an oracle spread has an oracle deck and the reverse;
  - `oracle_own` only with kind `own`; `oracle_one`/`oracle_three` only with kind `daily` or `paid`;
  - oracle spreads never have a guest or a partner subject;
  - an oracle draw never has a guidance card (checked in `start_draw` and by a trigger on `guidance_card`).
  The existing unique index (person, spread, day) gives Oracle its own daily allowance with no new rule.
- `draw_deck.stage` gains `oracle`: 52 Astro Oracle ids, orientations all `upright` (check), picks 1 or 3.
- New table **`own_oracle_card`**: `session_id` (cascade), `position` 1–3, `card_name` 1–60, `message` ≤280; primary key
  (session_id, position); only for `oracle_own` sessions.
- `guidance_card`: `role` check gains `both`; new `advice_pick` smallint and `advice_picked_at`. With `both`, `pick` is
  the Theme card and `advice_pick` the Advice card, from the same stored order, and the two differ (check). Otherwise
  `advice_pick` is null. Still one row per reading.
- `paid_reading.service` gains `oracle`: spread `one`/`three`, a draw session of spread `oracle_one`/`oracle_three`,
  `picked_by = person` (check), no guidance card. `paid_reading.guidance_count` (1 or 2) for a reader's guidance cards.
- Site setting `oracle_readings` (default off).
- `start_draw` gets an overload taking the read mode; the old ones stay during the deploy.

Security
- Mode, spread, role, position and card ids come from fixed lists checked by zod and the database. The sealed order is
  never sent before the pick. Pick order (Theme → tarot → Advice; Keep → Release → Embrace) is enforced on the server.
- Guests and partner requests asking for an oracle spread are refused on the server, not only hidden.
- Reader routing for oracle requests filters on `reads_oracle` on the server: queue, claims, assignment, checkout and
  payment confirmation.
- Typed text: length limits, hidden and direction characters refused, rendered as text, contact filter where a reader
  may see it, quoted as data in AI prompts.
- The site switch is checked on the server for new oracle draws and checkouts.

Speed (Workers Free)
- One 52-card shuffle and one SHA-256 per oracle draw, the same cost as a guidance card; Both uses the one shuffle.
  The CPU budget test gets an oracle-three case.
- Oracle art and meanings stay in their own chunks; Today loads the oracle chunk only when the Oracle segment is chosen.

## 13. My calls for the owner to check

1. **Names:** Oracle card of the day (今日神谕卡), Oracle three (神谕三张), switch Tarot · Oracle · Tarot + Oracle.
2. **The person always draws paid oracle cards.** Readers can't pick from their own oracle decks: Astro has no meanings
   for them, and Astro Oracle draws stay checkable.
3. **Two guidance cards with a reader:** first drawn is the Theme, second the Advice; the reader doesn't choose.
4. **Check-ins stay about tarot.** Oracle readings get no 7-day "did it fit?" question in v1.
5. **"Try today"** on the Oracle card of the day uses the card's existing Advice line (no new text).
6. **Own oracle logs: 1–3 cards, no positions.**
7. **Journal's Tarot filter includes Tarot + Oracle readings.**
8. **Existing people:** guidance None → Tarot; Theme/Advice → Tarot + Oracle with that role. New accounts start on Tarot.
9. **Offer oracle readings starts off**, separate from Offer guidance cards.
10. **No oracle readers available:** Ask offers only the AI reading for Oracle, and the checkout is refused.
11. **Seasonal spreads stay tarot**, with Theme, Advice or Both.

## 14. Build order and testing

Each part is its own PR, merged in order.

1. **This spec.**
2. **Part A, free Oracle:** migration 0043, the switch on Today (after #151), oracle draws and screens (W1–W4), verify,
   Journal filter, Patterns, share, export, own oracle logs (W7), portal switch and text. DEPLOYMENT §60.
3. **Part B, Both:** the second guidance card on free and paid readings (W5, W6). DEPLOYMENT §61 if it needs steps.
4. **Part C, paid Oracle:** Ask, AI prompt and checkers, routing, Desk (W6, W9), Orders. DEPLOYMENT §62.
5. **Part D, landing:** `/oracle-cards/` and `/zh/oracle-cards/` service pages, Oracle as its own way on the home page,
   sitemap and IndexNow; copy in Portal → Text → Landing.

Tests
- Unit: mode and role values; pick order for Both and Oracle three; lens lines; prompt lines for each source;
  checker wording; the Ask rules (which readers, which spreads, prices).
- Database: oracle spread/deck/kind checks; a guest, a partner or a guidance card on an oracle draw refused; one oracle
  card of the day and one Oracle three per day; Both picks differ; `own_oracle_card` limits; deletes cascade; the
  migration's mapping of existing people.
- API: start each mode; switch off; guest refused; Both order; paid Oracle by AI and by a reader; tarot-only reader and
  no-oracle-reader refusals; queue, claims and assignment filters; `oracle_off` refund; the 7-day random draw; own
  oracle log with AI.
- Browser (360 and 1280 px): switch on Today; Oracle card and Oracle three; Both on One card and Three pairs; Ask in
  each mode; Log a draw (Oracle); Journal filter; verify; Chinese.

## 15. As built (Part A, 20 Dec 2026)

Where the build is simpler than, or differs from, the plan above:

- **Migration 0043 leaves `guidance_role` as it was** and only fills `read_mode` (None → Tarot, Theme or Advice →
  Tarot + Oracle), so the Worker still running during the deploy reads the role the same way. Only `read_mode = both`
  seals a guidance card now. Choosing Theme or Advice (the old endpoint) also sets Tarot + Oracle, and None sets Tarot.
  Switching to Tarot + Oracle with a stored None starts on Advice.
- **The switch shows only the ways offered** (Tarot always; Oracle and Tarot + Oracle by their portal switches). With
  only Tarot it isn't shown, so Today looks as before. The role row offers **Theme · Advice** until Both (Part B).
- **Oracle three is picked in one request** of three positions in order (Keep, Release, Embrace), like a Three pairs
  stage; the fan fills the three slots as cards are chosen.
- **Switched off:** a new oracle reading is refused (`oracle_off`); one already started today still opens and finishes.
- **Own oracle logs** are spread `oracle_own` on deck `own_oracle` with no `draw_deck`; their AI reading comes in Part C
  (the own-deck checkout refuses them until then). `paid_read_mode` is left for Part C too.
- **Journal:** an **Oracle** chip joins the existing filter chips (All, One card, Three pairs, Oracle, Paid, Own deck,
  Zi Wei) rather than a separate All · Tarot · Oracle switch, so the Journal keeps one way of filtering.
- **Patterns:** the tarot numbers leave oracle readings out; the oracle cards block counts guidance cards and oracle
  readings together.
- **Deployment steps:** DEPLOYMENT §65 (§60–§64 went to the Zi Wei detailed chart). Parts B and C take the next numbers.

## 16. As built (Part B, Both, 20 Dec 2026)

- **One row, two picks.** `guidance_card.role` takes `both`; `pick` is the Theme card and the new `advice_pick` (with
  `advice_picked_at`) the Advice card, from the same 52-card seal. A check keeps them apart: `advice_pick` only on
  `both`, only after `pick`, never the same place, and `both` only on sealed cards. No `paid_reading.guidance_count`:
  a reader's **Two cards** is simply role `both` set at checkout (One card stays role null until the reader sets it).
- **`user.guidance_role` and `user.paid_guidance`** take `both`. Today's role row is **Theme · Advice · Both**; Ask
  offers **Theme · Advice · Both** for AI readings and **One card · Two cards** for a reader who reads oracle cards.
- **Picking:** the first guidance pick is the Theme card (before the tarot); the next one, at another place and only
  once the tarot is done, is the Advice card. Repeating the Theme pick is a retry. The fan dims the Theme card's place
  for the Advice draw (still reachable by arrow keys, but it can't be picked). The seal's order is revealed on Verify
  only once both cards are drawn, so the second card can't be chosen by name.
- **Paid:** an AI reading with Both writes once both cards are drawn; a reader's request reaches the reader once both
  are drawn. The reader sees both cards on the Desk with their roles and no role switch. The 7-day (AI) and 24-hour
  (reader picks) random draw fills whichever card is missing, never the same place twice.
- **AI prompt:** two guidance lines (theme, then advice); the writer opens with the theme and closes with the advice.
  The paragraph limit stays at 7 (one per position, plus one for each guidance card fits every paid spread).
- **Reading:** the Theme row above, the Advice row below; **Read both messages** on the Advice row opens one sheet with
  the two. Journal chip "Guidance · Hope · Patience"; share line "Theme · Hope  ·  Advice · Patience"; Verify shows one
  oracle seal with both picks; Download my data gives `role: both`, `card` and `adviceCard`; Patterns counts both.
- **Logs stay one card.** Logging a draw (own deck) still offers one guidance card, Theme or Advice.
- **Wording:** Ask's AI options use the short role names with a note per choice (board W6), replacing "Theme · drawn
  first" and "Advice · drawn last".
- **Bundle budget:** the new lines tipped `/draw/one` over the 200 KB first-load budget (200.1 KB). The app's Vite
  build now ships only each wording line's default (`{ key: { default } }`), not the portal's label, place and limit:
  `/draw/one` 179.6 KB, `/today` 152.2 KB.
- **Deployment steps:** DEPLOYMENT §68 (§66 went to Zi Wei E6, §67 to Numbers patterns). Migration
  `0045_guidance_both` (0044 went to Numbers patterns).

## 17. As built (Part C, paid Oracle, 20 Dec 2026)

- **`paid_reading.service` = `oracle`** (migration `0046_paid_oracle`): spread `one`/`three` at the existing AI or
  reader price; its draw is `oracle_one`/`oracle_three` on `astro_oracle`, sealed at payment, all upright. The check
  keeps `picked_by = person`, and the oracle no-guidance trigger now also refuses a guidance card on a paid Oracle
  reading. No `paid_reading.guidance_count` (Part B used role `both` instead).
- **Ask (W6):** Read with **Tarot · Oracle · Tarot + Oracle** (only the ways offered). It replaces the "Add a guidance
  card" switch: Tarot + Oracle is the guidance card, Tarot has none. Oracle shows One card · Oracle three, "The same
  price as a tarot reading of the same spread", no Who picks (the person draws), and no guidance row.
  `user.paid_read_mode` (`tarot`/`oracle`) remembers Oracle for the next Ask; Tarot + Oracle is still remembered by
  Ask's guidance choice. Today's switch is untouched.
- **Readers:** Any oracle reader, and readers tagged Reads oracle cards; tarot-only readers are shown greyed with
  "Reads tarot only". With no oracle reader taking requests, A real reader is disabled with "No oracle readers are
  available right now", and the server refuses (`no_oracle_readers`); a chosen tarot-only reader is refused
  (`reader_unavailable`). Queue, claims, routing and portal assignment all use the same oracle-reader rule as the
  guidance card. A chosen reader who stops reading oracle cards before payment: released at once (`oracle_off`).
- **Switch off:** new Oracle checkouts are refused (`oracle_off`); own oracle logs can still be read by AI.
- **Prompts (§11):** oracle cards carry `oracle: astro | own`. The writer, both checkers, the reader screen and the
  challenge switch to oracle wording: always upright, positions Keep (what is already serving you) · Release · Embrace,
  reflect don't predict, 1–3 paragraphs for one card and 1–5 for three; an own deck's card is quoted data with the
  person's own words as its only meaning. Chinese: 神谕卡 and the Chinese card names.
- **Own oracle logs (§8):** Log a draw → Oracle gains Who reads it (Myself · AI reading); the draw page offers the AI
  reading too. One card is priced as One card, two or three as Three pairs. Own-deck AI limits apply.
- **Screens:** paid draw uses the oracle fan (`DrawOracle` with `paid`); the reading shows Astro Oracle faces with
  Keep · Release · Embrace, or an own deck's typed cards; Journal's waiting list names Oracle readings; the Desk (W9)
  names the spread, shows each card's position and line, "Drawn by Alex · Astro Oracle · upright" and Astro's message,
  and labels the reply's paragraphs Keep · Release · Embrace.
- **Emails** name "Oracle card" / "Oracle three". **Challenge this reading** works on Oracle readings at the
  existing challenge price. **Download my data** marks `service: oracle`.
- **Portal:** Orders shows "Oracle · One card" / "Oracle · Oracle three" with a Service filter (Tarot · Oracle ·
  Zi Wei); assignment greys tarot-only readers; the dashboard adds Oracle readings and tarot readings with guidance
  cards (counts only).
- **Deployment steps:** DEPLOYMENT §71 (§69 and §70 went to the Zi Wei month share).

## 18. As built (Part D, landing, 20 Dec 2026)

- **New pages:** `/oracle-cards/` and `/zh/oracle-cards/`, on the same service page template as Tarot, Guidance cards
  and Zi Wei Dou Shu: heading, what an oracle reading is, a four-row "What's free" table (Oracle card of the day,
  Oracle three, own oracle deck logs: free; an Oracle reading of your question: priced), How it works, five questions
  (also given to search engines as FAQ data), and links to the other three ways. Share images `og/oracle-en.png` and
  `og/oracle-zh.png` (Oracle three fanned: Gratitude, Rest, Becoming), made with `scripts/og-image.py oracle`.
- **Order everywhere:** Tarot · Oracle cards · Guidance cards · Zi Wei Dou Shu (the app's Tarot · Oracle · Tarot +
  Oracle, then Zi Wei): header menu, footer, "Also in Astro" links, sitemap and IndexNow (now 10 addresses).
- **Home page:** the ways scene has four steps. On desktop with motion the picture turns from the Star into an
  oracle card (Gratitude), then into the guidance card, then into the Zi Wei chart; phones and reduced motion show
  each step's own picture. Its label reads "Four ways to read".
- **Wording:** 33 lines for the new page (**Oracle cards page**), five for the new home step, one menu line, in
  English and 中文. The guidance cards page and home step now mention Both (Theme, Advice or Both).
- **Deployment steps:** DEPLOYMENT §72 (after Part C's §71).
