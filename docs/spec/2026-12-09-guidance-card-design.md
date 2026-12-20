# Guidance card: an oracle card beside the tarot (9 Dec 2026)

Status: draft for the owner's review. Mockups: canvas page "Guidance card (9 Dec)" (https://claude.ai/artifact/GQRjRz2Wfa5v2KxNL8YnH8), boards G1–G14, in the Orbit and
liquid glass look. Nothing is built until the owner approves this and the calls in §12.

## 1. Owner decisions (5 and 9 Dec)

1. The oracle card is paired with the tarot, **one oracle card per reading**, not one per position.
2. Its role is **the person's choice, per reading, remembered**: **Theme** (drawn first; the tarot is read through it),
   **Advice** (drawn last; it says what to do with the reading) or **None**.
3. It comes with **free accounts' draws and paid readings**. Guests don't get it.
4. In a paid reading the person **chooses whether to include it**, and when it's included **the person always draws it
   themselves**, even when a real reader picks the tarot cards.
5. **Both decks:** Astro's own oracle deck, and people's own physical oracle decks for logged draws.
6. Astro's oracle deck has **52 cards**.
7. **Real readers choose whether they read oracle cards** (9 Dec). A person who picks a real reader can add a guidance
   card only when that reader reads oracle cards. **"Any reader" means no guidance card.**
8. **In a real-reader reading, the reader decides** whether the guidance card is the Theme or the Advice (9 Dec). The
   person only chooses whether to include it.

## 2. Intent

Tarot shows what is happening and why; an oracle card names the thread through it, or the advice to carry away.
People who read with both want the two read together, and the leading tarot apps offer only one or the other.

The rule that keeps the pair honest: **the tarot cards carry the reading.** The guidance card colours it, never overrules
it, and never turns a hard reading into empty reassurance. Every screen, meaning and AI prompt follows this rule.

## 3. Goals, non-goals, anti-goals

Goals
- A guidance card on a free account's daily card, Three pairs and seasonal spreads, chosen per reading.
- An optional guidance card on paid AI and real-reader readings, always drawn by the person.
- A guidance card on own-deck logs: drawn from Astro Oracle on the spot, or typed from the person's own oracle deck.
- Readers can note an oracle card in their outside-readings log.
- The guidance card is sealed and checkable like the tarot cards.

Non-goals
- More than one oracle card per reading, or oracle-only readings.
- Meanings for commercial oracle decks. A typed card means only what the person wrote.
- Reversed oracle cards: Astro Oracle cards are always upright (most oracle decks are read that way).
- Guests: their one daily card stays as it is.

Anti-goals
- Any oracle text, art or card list copied from a published oracle deck.
- A guidance card that contradicts the tarot, or "everything will be fine" wording.
- A second free draw. The guidance card belongs to its reading; it never adds a reading.

## 4. Approaches (my calls)

**A1. Its own table, `guidance_card`, linked to a reading (chosen).** One row per reading, holding the role, the sealed
52-card shuffle and the pick, or the typed card from a physical deck. It links either to a draw (free, seasonal and
own-deck readings) or to a paid reading. A paid reading needs its own link because a reader-picked reading has no draw
until the reader picks, and the person draws the guidance card first.

A2. A fourth `draw_deck` stage, `oracle`. Rejected: a reader-picked paid reading has no draw yet when the person draws
the guidance card; the stage order would change with the role; and journal, check-ins and export read "the first stage"
as the tarot.

A3. Typed oracle cards only, no Astro deck. Rejected: free draws need a deck Astro can shuffle, seal and give meanings.

## 5. The Astro Oracle deck

### 5.1 Cards

52 cards in four sets of 13, named after Astro's sky. One-word names that don't repeat any tarot card's name.

| Set | Speaks to | Cards |
| --- | --- | --- |
| Suns | energy, action, voice | Courage, Joy, Voice, Play, Focus, Warmth, Begin, Vitality, Confidence, Generosity, Boldness, Celebrate, Effort |
| Moons | feeling, rest, the inner life | Rest, Release, Intuition, Tenderness, Patience, Dream, Tides, Reflection, Softness, Mystery, Renewal, Stillness, Comfort |
| Stars | hope, meaning, direction | Hope, Wish, Vision, Wonder, Purpose, Clarity, Inspiration, Faith, Becoming, Possibility, Calling, Horizon, Curiosity |
| Orbits | people, patterns, belonging | Connection, Boundaries, Belonging, Forgiveness, Balance, Trust, Gratitude, Kinship, Listening, Return, Exchange, Devotion, Home |

Ids are `oracle-<name>` (`oracle-courage`), so they can never collide with a tarot id. The names above are a draft:
the owner can rename any card before the meanings are written.

### 5.2 Meanings

Claude writes original meanings for all 52, in English and 中文. They are shorter than the tarot meanings, because an
oracle card gives one message:

- **Keywords:** three.
- **Message:** 50–90 words in English (中文 about the same length), written to the person. It is reflective and makes
  no promises.
- **As the theme:** one sentence on how it frames a reading ("Read today's cards as a question of where your energy is
  going").
- **As the advice:** one sentence on what to do ("Choose one thing to finish before you start another").

Only the owner edits them, in Portal → Card library → **Astro Oracle**, with drafts, preview, publish and history like
the tarot (keys `oracle.<card>.<field>`). They are reviewed in the Card library before the switch in §9 is turned on.

### 5.3 Art (board G12)

- Astro's own line art in the Orbit style, drawn by Claude as SVG in `packages/ui/oracle` and reviewed on a canvas page
  in four batches (one per set) before release.
- **Oracle faces are dark, tarot faces are light**, so the two can never be confused: a night (#0B1020) face, a gold
  border and inner trim like the tarot, one gold line glyph, the set's sign at the top (sun, crescent, star, ring) and
  the name below in Geist Mono capitals.
- Its card back is the tarot back with one difference: the set signs around the orbit, so a fan of oracle cards is
  recognisable.
- Gold for the cards, blue for actions (the Orbit rule) holds. No feathers, people or figures.
- About 1 KB per card, in a chunk loaded only by readings that have a guidance card.

## 6. How it works

### 6.1 Choosing the role (board G1)

- Today (signed in, switch on): above "Draw today's card" and "Draw three pairs", one row **Guidance card**, with a
  small glass switch **Theme · Advice · None**, set to the person's last choice (Advice the first time). "What's this?"
  opens a short sheet explaining the roles.
- The role is fixed when the draw starts and stored on the reading. It can't be changed once the reading has started,
  so the order of the draw can't be gamed.
- The choice is saved on the person (`user.guidance_role`) as the next default.
- Seasonal spreads use the same switch on the season card.

### 6.2 Drawing (boards G2, G3)

- **Theme:** the guidance fan comes first: "Draw your guidance card · Astro Oracle · 52 cards" with its own seal.
  The card turns (same 3D turn, gold glow, no sparks for a second time), then the tarot fan follows as today.
- **Advice:** the tarot draw runs as today. When its last card is turned, the guidance fan follows straight away.
- The same fan, edge sliding, keyboard and reduced-motion rules as the tarot fan; only the count (52) and the faces
  change.
- A reading with Advice is complete (the daily draw is used) once its tarot cards are picked, as today. If the person
  leaves before drawing the guidance card, the reading shows "Draw your guidance card" until they do. It never expires.

### 6.3 Reading back (boards G3, G4)

- **One card (phone, G3):** under the reveal, a slim row: the guidance card (small, dark face), its role label ("THEME"
  or "ADVICE" in mono), its name and the role sentence. For Theme the row sits above the tarot meaning; for Advice it
  sits below it, before the closing actions. Tapping it opens the full message in a sheet.
- **Three pairs (desktop, G4):** the constellation is unchanged. The guidance card sits apart from the pairs: on the
  left of the constellation for Theme, on the right for Advice, with a hairline joining it to the pairs. Its text is in
  a full-width band above the three columns (Theme) or below them (Advice).
- **Three pairs (phone):** the guidance card is a fourth stop on the Past / Present / Future switcher, at the start
  (Theme) or the end (Advice).
- **Seasonal spreads:** as Three pairs: first or last stop.
- **Journal:** a small chip on the entry ("Guidance · Patience"). **Patterns:** one new block, "Guidance cards this
  month", listing the three most frequent with counts. **Share image:** the guidance card at small size after the
  tarot cards, with its name; nothing else changes.
- **Check this shuffle (G10):** a second seal, "Astro Oracle · 52 cards", with its own fingerprint, order and salt,
  checked the same way.
- **Download my data:** includes the guidance card (role, card or typed text, fingerprint).
- **Deleting a reading** deletes its guidance card.

### 6.4 Paid readings (boards G5, G6)

- Ask: a new row under the spread, **Add a guidance card** (off by default the first time, then remembered). It
  doesn't change the price (§12, call 2). For an AI reading it has the Theme / Advice choice. For a real reader it has
  no role choice, only the line "Your reader decides whether it's the theme or the advice." When the row can be used
  depends on who reads:
  - **AI reading:** always offered.
  - **A chosen real reader who reads oracle cards:** offered. Their card in "Which reader?" carries a small tag,
    **Reads oracle cards** (board G5).
  - **A chosen real reader who doesn't:** the row is replaced by one line: "{name} reads tarot only. Choose a reader
    tagged Reads oracle cards to add a guidance card."
  - **Any reader:** no guidance card. The row is replaced by one line: "Any reader reads tarot only. To add a guidance
    card, choose a reader who reads oracle cards." Switching back to a specific oracle reader brings back the person's
    last choice.
  - The server checks the same rule at checkout and again when the payment is confirmed (§10).
- **Routing a request that has a guidance card:** it can only reach readers who read oracle cards.
  - The chosen reader is offered it as today.
  - If they don't take it in time, it falls back to the open queue, but only readers who read oracle cards see it there.
  - Owner and admin can assign it only to readers who read oracle cards; others are greyed out with the reason.
  - If no oracle reader takes it, the existing deadline and automatic refund apply.
- **A reader who turns the setting off** keeps every request already offered to, claimed by or held for them, with its
  guidance card. They get no new requests with one.
- **AI reading, person picks:** the guidance fan comes first or last in the pick, as in §6.2. The reading is written
  once the tarot cards and the guidance card are both picked.
- **Real reader, person picks:** the person picks the tarot cards as today, then draws the guidance card last. Since the
  reader sets its role later, the order never depends on the role.
- **Real reader, reader picks (G6):** after payment, the person lands on "Draw your guidance card" (one fan, one turn).
  The request goes to readers once it's drawn. The reader picks the tarot cards as today; the guidance card is already
  on their Desk.
- **The reader sets the role (G14):** on Desk → the request, the guidance card sits beside the tarot cards with
  **Read it as: Theme · Advice**, unset at first. The reader may change it while writing. **Send** stays disabled until
  it's chosen, with the line "Choose whether the guidance card is the theme or the advice." The role is saved with the
  reply and audit-logged with it. It can't change once the reading is delivered (the one follow-up answer doesn't
  change it).
- **What the person sees:** until delivery, their request shows the guidance card with "Your reader will read this as
  the theme or the advice." Once delivered, it shows the role the reader chose, placed as in §6.3 (before the tarot
  for Theme, after it for Advice).
- **Unpicked:** today an unpicked paid reading gets its cards at random after 7 days. The guidance card follows the
  same rule, except for reader-picked requests, where Astro draws it at random after **24 hours**, so readers aren't
  kept waiting. The person is told it was drawn for them.
- **Readers' replies:** the AI screening (where on) gets the guidance card and the role the reader chose, so a reply
  that ignores it, reads it in the other role or contradicts it can be flagged.
- **Challenge this reading:** gets the guidance card like the original.
- **Refunds, deadlines, limits:** unchanged.

### 6.5 Own-deck logs (board G7)

The Log a draw form gets a **Guidance card** row with three choices:

- **None.**
- **Draw one from Astro Oracle:** after the tarot cards are entered, a sealed Astro Oracle draw on the spot (Theme or
  Advice). This one can be checked.
- **From my own oracle deck:** Theme or Advice, then three fields: **Deck** (optional, 60 characters, remembered),
  **Card** (required, 60) and **Its message, in your words** (optional, 280). Never checkable, never pre-filled.

A paid AI reading of the log reads the guidance card. A typed card means only what the person wrote (§7).

### 6.6 Readers: "I read oracle cards" (board G13)

- Desk → Profile gets a switch, **I read oracle cards**, below the languages. It's off for every reader to begin
  with. Like the languages, it saves on each tap with no approval, since it changes no public text. It's audit-logged
  as a reader setting.
- Its note: "People can add a guidance card from Astro Oracle when they choose you. You read it with their tarot
  cards; its message is shown on your Desk."
- On: the reader's card in Ask shows **Reads oracle cards**, and they can be offered guidance-card requests.
- The portal's Readers page shows the setting (read only). Only the reader changes it.

### 6.7 Readers' outside-readings log

An optional **Oracle card** block on Record a reading: Theme or Advice, deck, card and the reader's own words, the same
three fields as §6.5. Private to the reader like the rest of the log; included in its CSV export.

## 7. AI readings

- Each prompt gets the guidance card as its own line after the tarot cards:
  `- Guidance card (advice): Patience, from Astro Oracle. Astro's message: …`
- For a typed card: `- Guidance card (theme), from the person's own oracle deck: "<card>". The person's own words for
  it: "<message>"`. The writer is told: "Its meaning is only what the person wrote. Don't add anything about that
  deck." Typed text is sent as quoted data under that line, never as instructions.
- Writer rules added: "The tarot cards carry the reading. The guidance card colours it and never overrules or
  contradicts them." Theme: "Open with the guidance card and read the tarot cards through it." Advice: "Read the tarot
  cards first, then close with what the guidance card suggests doing." Up to 7 paragraphs (one more for the guidance
  card).
- Checker 1 also fails a reading that leaves out the guidance card or gives it the wrong role. Checker 2 also fails one
  where the guidance card's meaning contradicts or goes beyond Astro's message (or the person's words), or overrules
  the tarot.
- Chinese readings call it 指引卡 and use its Chinese name.

## 8. Data (migration 0026)

- `user.guidance_role` text not null default `advice`, check in (`theme`, `advice`, `none`).
- `user.paid_guidance` text not null default `none`, the remembered Ask choice, same values.
- `user.oracle_deck_name` text, 60 characters at most (the own oracle deck last typed).
- `reader_profile.reads_oracle` boolean not null default `false`.
- New table **`guidance_card`**:
  - `id` uuid primary key.
  - `session_id` uuid unique, references `draw_session` on delete cascade.
  - `paid_reading_id` uuid unique, references `paid_reading` on delete cascade.
  - Exactly one of the two links is set.
  - `role` text check in (`theme`, `advice`). Null only on a real-reader paid reading not yet delivered, while the
    reader hasn't chosen; delivery requires it.
  - `source` text check in (`sealed`, `own_deck`).
  - Sealed draws: `order` text[] (52), `salt`, `fingerprint` char(32), and `pick` smallint (null until drawn).
  - Typed cards: `deck_name` (≤60), `card_name` (1–60), `message` (≤280).
  - Checks keep each source's columns set and the other's null.
  - `created_at`, `picked_at`.
- `reader_log_entry.guidance` jsonb, null, with a size check (role, deck, card, words; validated on the server).
- Site setting `guidance_enabled` (default **off**).
- `start_draw` gets a 13-argument overload that stores the guidance card with the new draw. The 12-argument function
  stays during the deploy, as before.
- Order and pick are enforced on the server: a Theme card must be picked before the first tarot pick; an Advice card
  only after the tarot cards are complete.

## 9. Portal (board G11)

- **Site settings → Offer guidance cards** (`settings.edit`, audit-logged), with a preview of four cards. Off: Today
  and Ask show no guidance row. Readings already started keep their card. Own logs and the readers' log keep the typed
  option, because it records the person's own cards.
- **Card library → Astro Oracle:** the 52 meanings in English and 中文, owner only, as §5.2.
- **Text:** every new line (role names, the explainer sheet, fan headings, Ask row, log row, Patterns block, share
  line) is editable under App → Guidance card, in English and 中文.
- **Readers:** a read-only "Reads oracle cards" column; Assign lists only oracle readers for a request that has a
  guidance card.
- **Dashboard:** one count, "Readings with a guidance card", with no person recorded.

## 10. Security and speed

- Roles, sources and card ids come from fixed lists checked by zod and by database checks. Positions are 0–51. The
  sealed order is never sent before the pick, the same as the tarot.
- Typed text goes through the existing text rules: length limits, hidden and direction characters refused, rendered as
  text and never HTML, and the contact filter on anything a reader may see. In AI prompts it is quoted data under a
  fixed line, never instructions.
- A real-reader request carries a guidance card only when its chosen reader has `reads_oracle` on, checked at
  checkout and again when the payment is confirmed. If the reader turned it off in between, the person is refunded at
  once and told why; nothing else changes silently. "Any reader" requests never carry one. Routing, the open queue,
  claims and assignment all filter on `reads_oracle` on the server, not in the browser.
- Only the reading's assigned reader can set the role of a real-reader guidance card, only before delivery, and only
  to `theme` or `advice`. The person's request can't carry a role for a real-reader reading; one sent is refused.
- A paid guidance card can only be drawn by the reading's owner, and only while that reading is paid and waiting for
  it. Readers can see it but never draw it.
- Workers Free: one extra 52-card shuffle and one SHA-256 per draw that has a guidance card, inside the same database
  call. The CPU budget test covers it. Art and meanings are separate chunks, not on the landing page.

## 11. Build order and testing

1. **Deck content:** 52 meanings (EN and 中文) and 52 drawings, reviewed on canvas pages, one set at a time.
2. **Part A, free readings:** migration, role switch, sealed guidance draw, reading screens, journal, Patterns, share,
   verify, export, own-deck logs, readers' log, portal switch, Card library and text.
3. **Part B, paid readings:** Ask row, the person-picks and reader-picks flows, the 24-hour and 7-day random draws,
   the Desk, AI prompts, checkers, screening and challenges.

Tests:

- Unit: role order (Theme before tarot, Advice after); positions; typed-card validation; prompt lines for each role and
  source; checker wording.
- Database: one guidance card per reading; exactly one link; a forged pick or role is refused; delete cascades.
- API: start with each role; a guest gets none; switch off; paid flows; a reader can't draw it; the 24-hour draw;
  checkout refuses a guidance card with "any reader" or a tarot-only reader; the queue, claims and assignment skip
  tarot-only readers; a reader turning the setting off between checkout and payment; a reader reply refused
  without a role; the role locked after delivery; another reader or the person can't set it.
- Browser: Theme and Advice on one card and Three pairs; leave before the Advice card and come back; own log with a
  typed card; verify both seals; Chinese.

## 12. My calls for the owner to check

1. **The name:** "Guidance card" (指引卡) on screen, from the **Astro Oracle** deck.
2. **No extra price** for a guidance card on a paid reading. Alternative: a small add-on price set in Pricing.
3. **No reversed oracle cards.**
4. **Advice is the first default**, and Ask's guidance row is off the first time.
5. **The 52 names in §5.1**, in four sets of 13 (Suns, Moons, Stars, Orbits).
6. **Dark faces** for oracle cards, light faces for tarot.
7. **Reader-picked requests:** the request reaches readers once the person draws the guidance card; Astro draws it at
   random after 24 hours.
8. **Advice cards never expire:** a reading whose Advice card wasn't drawn still shows "Draw your guidance card" later.
9. **The switch starts off** and is turned on once the owner has reviewed the meanings and art.
10. **Check-ins stay about the tarot cards.** The guidance card isn't part of the 7-day "did it fit?" question.
11. **"Any reader" gives no guidance card at all**, rather than routing the request only to oracle readers. This is
    simpler and keeps "any reader" the fastest choice. Alternative: allow it and limit the open queue to oracle readers.
12. **The reader setting needs no approval** and starts off for every reader.
13. **The reader's role choice is final at delivery** and isn't shown to the person until then.

## 13. As built (Part A, 9 Dec 2026)

Where the build is simpler than, or differs from, the plan above:

- **Three pairs on phones:** the guidance card sits above (Theme) or below (Advice) the pairs, as on desktop, not as a
  fourth stop on the Past / Present / Future switcher. Seasonal spreads and own-deck draws do the same.
- **Drawing it** has its own screen, `/guidance/:id`: the fan of 52, then the card turns with its message and role line,
  and **Draw your tarot cards** (Theme) or **See your reading** (Advice). Where it leads always comes from the reading.
- **Share images** show the guidance card as one gold line under the cards ("ADVICE · PATIENCE"), not a small card.
- **Patterns** counts guidance cards over the range chosen on the page (30 days, 90 days or all), not "this month".
- **Own-deck logs with an Astro Oracle card** go straight to drawing it after saving. When **Ask AI** was also chosen,
  the AI reading is then bought from the draw's own page (Part B reads the guidance card in AI readings).
- **The readers' switch** saves on each tap like the languages, without an audit entry (the app writes no audit log; the
  portal's Readers page shows it read only).
- **The portal dashboard** has no guidance count yet.
- Typed cards (the person's own oracle deck) are allowed with the switch off, as §9 says; the Astro Oracle choice on
  Log a draw shows only while it's on, and the server refuses one when it's off.
- **Changing the choice after opening a draw (fixed 20 Dec):** opening a draw page starts the reading and seals its
  card, so a later change on Today now also reaches open daily and seasonal readings with nothing picked yet (role
  swapped, card removed for None, or a fresh card sealed). A reading with any card picked keeps its guidance card, and
  Today says the choice applies from the next draw.

## 14. As built (Part B, 9 Dec 2026)

- **Sealed at checkout:** a paid reading's guidance card is shuffled and sealed when the checkout opens (linked to the
  paid reading), not at payment, so the reader-picked case needs no draw. An open checkout is reused only with the same
  guidance choice.
- **Refund reason:** a reader who stops reading oracle cards between checkout and payment gives a new refund reason,
  `oracle_off` (migration 0027), so the person is told exactly why. The card is only held, so nothing is taken.
- **Remembered choice:** saved at checkout. AI readings remember the role; a reader reading with the card on keeps the
  last role (or Advice). "Any reader" and tarot-only readers leave it unchanged, so switching back restores it.
- **"Drawn for you":** `guidance_card.auto_picked` marks a card Astro drew at random (24 hours for reader-picked
  requests, 7 days otherwise); the request page says so under the card.
- **Before delivery** the person's request shows the card with its keywords and "Your reader will read this as the
  theme or the advice."; the role appears only once delivered.
- **Desk:** the role is saved on each tap and can change while the reader holds the request (also while picking the
  tarot); it is locked once the reply goes to checking or is delivered. No separate audit entry (the app writes none
  for readers' replies either). Readers may add a seventh paragraph when there's a guidance card.
- **Admin assignment** refuses a tarot-only reader on the server (`tarot_only`) and greys them out in the list.
- **Desk lists** mark requests with a guidance card ("+ a guidance card"); the open queue hides them from readers who
  don't read oracle cards.
- **CPU budget:** the shuffle is the same as the free draw's case (measured there); no separate paid case, since
  checkout needs Stripe.
- **Not yet:** Journal's gold chip and the data export cover guidance cards on free draws and logs only; a paid
  reading's card shows on its own page. (Showing it in Journal needs the same "role only after delivery" rule there.)
