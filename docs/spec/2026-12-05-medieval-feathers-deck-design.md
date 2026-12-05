# Medieval Feathers Tarot alongside Astro's deck, and Astro Marseille

Status: draft for the owner's review (5 Dec 2026). Mockups: canvas page "Medieval Feathers deck (5 Dec)", boards F1–F8 (Part A), B1–B6 (Part B) and O1–O2 (art options; O1 chosen), in the Orbit look. Nothing is built until the owner approves this and the calls in §9.

Owner decisions (5 Dec, later the same day):
- A Marseille deck can be **selected instead of the default deck** (Astro's current deck) for Astro's own draws.
- Its art is **Astro's own line art** (option 1 on the canvas boards O1/O2), not the publisher's images, so no licence is needed.
- It is called **Astro Marseille**, not "Medieval Feathers", so it can't be mistaken for the publisher's deck.
- It has **80 cards**, including La Foundre and Le Consultant drawn in Astro's own style.

That is Part B below.

## 1. Intent

The owner reads with the Medieval Feathers Tarot (Jay R. Rivera and Alejandro R. Rozán; Blue Angel Publishing, with Llewellyn in the US) and wants it in Astro alongside Astro's own deck.

The deck is not a copy of Astro's 78. It is an 80-card Tarot de Marseille deck:

- 22 trumps with Old French titles. In the Marseille order Justice is VIII and Strength is XI (Astro uses the Waite order, Strength VIII and Justice XI). Death is traditionally left untitled (XIII).
- 56 minors with pip number cards (no scenes) and court cards; Marseille suits are Bâtons, Coupes, Épées and Deniers.
- Two extra cards that no other Astro card matches: **La Foundre** (lightning) and **Le Consultant** (a card for the person asking).
- A feather from a different bird on every card. The feathers have their own meanings in the 232-page guidebook and can be read alone as an oracle.

## 2. The licence question (read this first)

The deck's artwork, its feather assignments and its guidebook text belong to their creators and publisher. Owning a physical copy, or photographing it, does not give Astro the right to show those cards in the app, in share images or in AI readings. Blue Angel Publishing also sells its decks digitally in its own app, so a licence for Astro is possible but not something to assume.

So this plan has two parts:

- **Part A, buildable now, no licence needed:** Astro knows the deck's *structure*. Anyone drawing from their own physical Medieval Feathers deck (the owner as a reader, readers, and ordinary users logging their own draws) can record exactly what they drew, under the deck's titles and numbering, including the two extra cards. Astro shows its own card faces and its own meanings. No artwork, feather meanings or guidebook text is copied.
- **Part B, no licence needed:** Astro Marseille, Astro's own 80-card Marseille deck with original line art, which people can choose instead of the Astro deck for Astro's own draws (§8). The publisher's art is never used; showing it would still need a written licence from Blue Angel Publishing.

Card *titles* such as "La Justice" or "Le Bateleur" are the traditional Tarot de Marseille names, used for 300 years; Astro may show them so a log matches the cards on the table. The two extras' names identify those cards and are used the same way. Astro never says or suggests it is connected with the deck's makers.

## 3. Goals, non-goals, anti-goals

Goals (Part A)
- Log a draw from a physical Medieval Feathers deck in three places: a person's own-deck log, a reader's own-deck pick for a paid request, and a reader's log of outside readings.
- See the deck's own titles and numerals while choosing and reading back, with Astro's names alongside (in Chinese for Chinese users).
- Log La Foundre and Le Consultant like any trump, with an Astro meaning for each so free readings and paid AI readings work.
- One setting remembers "the deck I use"; each log can still change it.
- The owner can correct every title and numeral in the portal, because the printed cards are the reference and only the owner has them in hand.

Non-goals (Part A)
- Showing the deck's artwork anywhere, including photos people take of their own cards.
- Feather species or feather meanings in the app. A person can write the feather's message in their notes.
- The publisher's Medieval Feathers art in Astro's draws (Part B uses Astro's own art instead).
- Other decks. The design allows a second deck to be added later as data, but none is planned.

Anti-goals
- Any wording, screen or share image that reads as an official or endorsed Medieval Feathers product.
- AI readings that draw on the guidebook or invent feather meanings. Meanings come only from Astro's card library.
- A second set of card ids for cards that are the same card. "La Justice" in Medieval Feathers *is* Justice; it keeps the `justice` id so Patterns, the AI and every existing screen treat it as one card.

## 4. Approaches (my calls)

**A1. A deck is data, not a fork (chosen).** `packages/cards` gets a `decks.ts` describing each deck: which of Astro's 78 ids it contains, its extra cards, and its display titles and numerals. Astro's deck is the default. Draws gain one `deck` column. Every existing card id keeps working; only display and validation look at the deck.

A2. A separate set of 80 card ids for Medieval Feathers. Rejected: doubles the meaning library, splits Patterns ("Justice" and "La Justice" counted apart), and breaks the AI's meaning checks.

A3. Free-text card names for any physical deck. Rejected: no meanings, no AI reading, no Patterns, and typos.

## 5. How it works (Part A)

### 5.1 The deck in code

- `packages/cards/src/decks.ts`: `DeckId = "astro" | "medieval_feathers"`, each with `cards` (78 Astro ids), `extras` and `titles`/`numerals` defaults.
- Extras are two new `Card`s, `la-foundre` and `le-consultant`, arcana `major`, kept **out of** `majors` and `allCards` so sealed shuffles stay exactly 78. `getCard()` and `cardName()` know them.
- Default titles are the traditional Marseille spellings (Le Mat, Le Bateleur, La Papesse … La Maison Dieu … Le Monde; As/Deux … de Bâtons, Coupes, Épées, Deniers; Valet, Cavalier, Reine, Roi) with Marseille numerals (IIII, VIIII, XIIII …; Justice VIII, Strength XI; Le Mat unnumbered; XIII untitled). The owner checks them against the printed cards (this edition's spellings may differ, as "Foundre" does) and corrects them in the portal (§5.6).
- Titles stay French in both languages: they are what is printed on the card. The Astro name below follows the person's language.

### 5.2 Choosing the deck

- **Log forms** (own-deck log, reader log, reader pick) have a Deck row, Astro deck or Medieval Feathers, which remembers the deck the person last logged with (stored on the user as `user.log_deck`). Board F2. The Account setting in §8.2 is for Astro's own draws, not for physical decks.
- **Log a draw** (own deck, board F2), a reader's **Record a reading** (board F6) and a reader's **own-deck pick** for a request: a Deck row at the top, preset to the deck last logged with. Changing deck after choosing cards clears only cards the new deck doesn't have (the two extras, when switching back to Astro).
- **Card chooser** (board F3) for Medieval Feathers: tabs Atouts (trumps), Extras, Bâtons, Coupes, Épées and Deniers; each card shows the deck numeral, the deck title and the Astro name underneath. Search matches either name, ignoring accents ("epees", "justice", "8").

### 5.3 Spreads with the extras

- One card: any of the 80.
- Three cards (reader log): any three of the 80.
- Three pairs: La Foundre and Le Consultant may fill a trump (Major) space, as the deck counts them as trumps; never a Minor space.
- Le Consultant is logged as a drawn card. If a reader sets it aside as a significator, they say so in their notes (§9, call 3).

### 5.4 Reading back

- Card faces (board F4) keep Astro's own design: deck numeral at the top, Astro's glyph, the deck title, and the Astro name in small type. A small generic feather mark sits in the corner of Medieval Feathers cards. Extras get their own glyphs (a zigzag bolt, a seated figure).
- Under the cards: a tag "Your Medieval Feathers deck". The reading shows Astro's meaning for each card, as today. La Foundre and Le Consultant use new Astro meanings (§5.5).
- Journal entries show the same tag. Patterns counts cards by identity across decks (La Justice adds to Justice) and lists extras under their own names, with one line "Includes N draws from Medieval Feathers" (board F5).
- Share images (board F7) use the same faces and the line "Drawn from my own deck · Medieval Feathers". Nothing else about the deck appears.
- A reader's reading of a request drawn from their Medieval Feathers deck says "[Reader] drew these from their Medieval Feathers deck" to the person.
- Download my data includes `deck` on every draw and log entry.

### 5.5 Meanings and AI readings

- Claude writes **original** Astro meanings for La Foundre and Le Consultant, English and Chinese, from the general symbolism of a lightning strike and of the person asking, never from the guidebook. Same fields as the other 78; the owner reviews them in the Card library.
- AI writer, checkers and challenges: each card gets the deck title as its alias ("Justice (La Justice)"; in Chinese "正义 (Justice · La Justice)"). One added line: "The cards come from a Marseille-style deck (the Medieval Feathers Tarot) with pip minors. Use only Astro's meaning for each card; don't use the deck's guidebook or any feather meanings." Checker 1 accepts the deck title as the card's name.
- Price, limits and refunds don't change.

### 5.6 Portal (board F8)

- **Card library → Decks** (owner only): Medieval Feathers on or off (off hides it from every Deck row; past draws keep showing correctly); a table of 80 rows with numeral and title, edited with the same drafts, preview, publish and history as Text (keys `deck.medieval_feathers.<card>.title` and `.numeral`). Audit-logged as text edits.
- The two extras appear in Card library → Meanings like any card.
- Users shows each person's deck.

### 5.7 Data (migration 0021)

- `draw_session.deck` text not null default `astro`, check in (`astro`, `medieval_feathers`); a non-Astro deck only when `source` is `reader_deck` or `own_deck`.
- `reader_log_entry.deck`, same values.
- `user.log_deck` text not null default `astro` (the physical deck last logged with).
- No new tables. Own-deck validation (`ownDecks`) takes the deck and checks cards against that deck's 78 or 80.

### 5.8 Security and speed

- Deck ids are a fixed list checked by zod and by database checks; card ids are checked against the chosen deck on the server, never trusted from the browser.
- Titles are portal text, so they pass the existing text rules (length, no hidden characters, no links) and are rendered as text, never HTML.
- Deck data is a few KB, loaded with the card chooser chunk only; no new requests, nothing on the landing page.

### 5.9 As built (Part A, 5 Dec 2026)

Where the build is simpler than the plan above, by design:

- **Titles** are editable in **Portal → Text → App → Medieval Feathers deck** (drafts, preview, publish and history as any wording), in English and 中文; both default to the French. There is no separate Card library → Decks page. XIII has no title key, as it is untitled. "Épées" titles elide ("Deux d'Épées").
- **Numerals** follow the Marseille order in code and aren't editable.
- **No on/off switch** for the deck, and the Users page doesn't show it; either can be added if wanted.
- **Card chooser tabs** keep Astro's labels (Majors, Extras, Wands, Cups, Swords, Pentacles) on both decks; each card shows its French title, numeral and Astro name.
- **Meanings:** logged Medieval Feathers draws use Astro's meanings for the 78 shared cards, plus the new meanings for La Foundre and Le Consultant. The `marseille.` meaning set ships with Part B.
- **The deck last logged with** is stored on the user and read by the log forms from `GET /api/log-deck`, not from the session cookie, which caches values that rarely change.
- **Share images** keep Astro's card names; only the line becomes "Drawn from my own deck · Medieval Feathers".

## 6. Setup in the browser

After deploy: Portal → Card library → Decks, turn Medieval Feathers on, compare each title and numeral with the printed cards, publish. Check the two new meanings in Card library → Meanings (English and 中文). DEPLOYMENT.md gets a §30 with these steps.

## 7. Testing

- Unit: deck validation (80 cards, extras only in trump spaces, no duplicates, Astro deck rejects extras); title lookup with overrides; accent-free search.
- API: own-deck log, reader log and reader pick with each deck; a forged deck or card id is refused.
- Prompts: alias and deck line present only for Medieval Feathers draws.
- Browser: log a three-pairs draw with La Foundre, read it back, share image, Patterns count.

## 8. Part B: Astro Marseille, chosen instead of the default deck

### 8.1 What it is
- Astro's own 80-card Marseille deck: the 22 trumps in Marseille order, 56 minors with pip number cards, and La Foundre and Le Consultant.
- Titles and numbers are the same Marseille ones as the Medieval Feathers log (§5.1), from one shared table the owner edits.
- Art: Astro's own line drawings in the Orbit style (option 1, boards O1, B3–B5). Fine black lines and orbits on the light face, one small gold planet per card, and an Astro quill motif on some cards. Pip cards show their pips around a faint orbit. Court cards get their own simple symbolic drawings, designed when the deck is drawn.
- Drawn by Claude as SVG in `packages/ui`, like the existing glyphs, and reviewed by the owner card by card on a canvas page before release. Nothing is traced or adapted from the Medieval Feathers deck or any modern deck.

### 8.2 Choosing the deck (F1, B1)
- Account → Your deck: Astro deck (default) or Astro Marseille, each with a sample card. Saved as `user.deck`. Offered only while the portal switch is on (§8.5).
- It applies to the daily card, Three pairs, seasonal spreads and AI readings.
- A change counts from the next draw. Today's card stays as drawn, and changing deck never gives another free draw (the one-draw-a-day rule is per spread, not per deck).
- Today shows the deck count and an "Astro Marseille" tag with "Change deck" (B1).
- Guests always get the Astro deck; choosing a deck needs an account.
- Real readers' readings are unchanged: readers draw from their own decks (Part A).

### 8.3 The sealed draw (B2–B4)
- `draw_session.deck` is set when the draw starts, from `user.deck`, and never changes after.
- The server shuffles that deck's cards: 80 for one card and seasonal spreads. For Three pairs, the trump pool is the 22 trumps plus La Foundre and Le Consultant (24), and the Minor pool is 56.
- The fingerprint covers the deck id and its card list, so "Check this shuffle" proves which deck was shuffled (B2: "Sealed · Astro Marseille · 80 cards").
- The fan, edge sliding, keyboard and card back are the same as the Astro deck's; only the count changes.
- Reveal: the line art, the Marseille number and title, Astro's name below, and Astro's meaning.

### 8.4 Share images, AI and speed
- Share images draw the line art like any other card (B5).
- Meanings: Astro Marseille has its own meaning set, written in the Marseille tradition (number and suit for the pip cards, the numbered order for the trumps) from public-domain sources, never from the Medieval Feathers guidebook. Same fields as today, English and Chinese, editable by the owner in the Card library under keys prefixed `marseille.`. Draft of the trumps and extras for review: "Astro Marseille meanings: trumps and extras (draft)" (5 Dec); the 56 minors follow. Logged Medieval Feathers draws use the same Marseille set.
- AI readings get the card names and the Astro Marseille meanings.
- The art is SVG paths in the app's code: a few KB per card, in a separate chunk loaded only by people using Astro Marseille. No image store, no uploads and no extra requests, within Workers Free.

### 8.5 Portal (B6)
- Card library → Decks → Astro Marseille (owner only, audit-logged): a "Let people choose it" switch and a preview of the art. The art changes only through a code update.
- Turning it off moves everyone back to the Astro deck from their next draw. Past Astro Marseille readings keep their cards and art.

### 8.6 Data
- `user.deck` in (`astro`, `astro_marseille`); `user.log_deck` in (`astro`, `medieval_feathers`).
- `draw_session.deck`: `astro` or `astro_marseille` for Astro's own draws; `astro` or `medieval_feathers` for own-deck and reader-deck draws. `reader_log_entry.deck`: `astro` or `medieval_feathers`.
- The Astro Marseille switch lives in the existing site settings. Everything goes in migration 0021 if Parts A and B are built together, otherwise 0022 for Part B.

### 8.7 Build order
1. Part A (logging the physical Medieval Feathers deck).
2. Draw the 80 Astro Marseille cards and review them on a canvas page, in batches: trumps and extras first, then pips, then courts.
3. Part B: the deck choice, the sealed 80-card draw and the portal switch.

### 8.8 The publisher's art
Not used. Showing the Medieval Feathers images in Astro would need a written licence from Blue Angel Publishing, and the images would have to come from their own files, never from their shop page.

### 8.9 As built (Part B, 5 Dec 2026)

Where the build differs from or extends the plan above:

- **Fingerprint** is unchanged. The order of the 80 ids proves which deck was shuffled, so no deck id is added.
- **The switch** is in Site settings (**Offer Astro Marseille**), with a preview of three cards, not on a Card library → Decks page. The Card library has a deck switch (Astro / Astro Marseille) for the meanings. Migration 0023 (0022 went to card holds, PR #96). Admins can flip it as well as the owner (it's guarded by `settings.edit`, like the other site settings); 8.5 said owner only.
- **Share images** keep card names. No art is drawn on them for any deck yet.
- **Readers' readings** stay on the Astro deck whoever picks (ledger R7). The deck choice covers a person's own draws and AI readings only.
- **Extra screens show Marseille faces:** check-ins and the ask pages, so faces never mismatch. CardFace hides Part A's feather mark when line art shows. Verify has one extra wording line ("{deck} · {count} cards", key `app.deck.am.verify`).
- **Medieval Feathers logs** now read the Marseille meanings (`marseille.` keys), as 8.4 intended.
- **Unused:** the Medieval Feathers extras' Astro meaning entries (La Foundre, Le Consultant) are no longer read anywhere. Flag for removal. The Astro Card library no longer lists them (78 cards); the Astro Marseille list has them with the Majors. Any edits the owner published to them under the Astro deck (DEPLOYMENT §31 step 2) no longer show, so they need redoing under Astro Marseille (DEPLOYMENT §32 step 1 says so).
- **Account** loads the art file for signed-in people while the switch is on, for the deck choice's sample card. The page doesn't wait for it: it shows at once, and the sample stays a plain card until the art arrives, or if the download fails. Reading pages still wait for the art and meanings, and show the error screen if they fail.
- **Meanings:** most were lengthened to house length from the owner's draft, which stays at the start of each paragraph. Four summaries changed: Four, Six and Knight of Pentacles (English and 中文), and Four of Swords (中文 only).
- **Today** shows a started or finished draw with that draw's own deck; the next draw's deck shows only before anything is drawn.

Deferred minor items, for the owner to triage:

- Wording: "X is the number of Y" repeats in 34 minor cards (twice on screen in 20).
- Wording: some court-card lines are stiff in English and 中文; some doc lines read mildly predictive ("will"); 搂着 and 五圣杯「为洒出去的哀伤」 left as written; La Lune reversed sits at the 80-word floor.
- Le Consultant's reworded sentence was not listed in the Task 3 report (DEPLOYMENT §32 step 1 now names it).
- Wording: the Coupes reversed summary at packages/meanings/src/marseille/cups.ts:157 ("Overwhelmed by feeling, or giving too much") reads badly inside pairText: "Reversed, it can also mean overwhelmed by feeling, or giving too much."
- Shared extras are linked by object identity and this is not tested; no pairText test on a Marseille pair; no Chinese or XIII-alias Marseille tests; the Card library publish test does not cover mixed Astro and Marseille.
- Draw settings and deck are read as two parallel requests; no test that Astro one-card refuses 78 or 79; setDeck says "deck off" when the user row is missing.
- Failed deck save (409, 401) shows the generic save-failed message; arrowing twice within one save can briefly desync focus; the failed-save path is untested.
- Medieval Feathers own-draw loads the art file it never shows.
- The two art hooks agree only by timing; loading and failure on reading pages are untested (Account's are tested).
- No Chinese e2e for the deck choice.
- Three pairs fan label for screen readers says "Major Arcana, 24 cards" while the screen says "Trumps · 24 cards".
- Journal physicalDeck now carries the session deck (confusing); the deck lookup runs twice.
- "Change deck" is hidden on Today when today's card is Astro but the next draw is Marseille.
- The portal is English-only by design; the Card library link has a trailing "?"; art prop is a plain string; attribute values are not checked against the palette.

## 9. My calls for the owner to check

1. **Build order:** Part A, then the 80 drawings reviewed in batches, then Part B (§8.7). No licence is needed for either part.
2. **Claude writes original meanings** for La Foundre and Le Consultant (needed for AI readings). Alternative: no AI reading for draws containing an extra.
3. **Le Consultant is logged as a drawn card**; significator use goes in notes. Alternative: a separate "Set aside as the person" slot on every spread.
4. **Deck title first** on card faces, Astro name below. Alternative: Astro name first.
5. **No feathers in the app.** Alternative: a free-text "Feather" field beside notes (the person's own words, never pre-filled).
6. **The landing page doesn't name the deck.** At most "Log draws from your own deck, Marseille-style included", to avoid suggesting an endorsement.
7. **Readers' cards don't show their deck** on the Ask page; the deck shows only on readings drawn from it.
8. **Two settings:** Account → Your deck chooses the deck for Astro's draws; the log forms remember the physical deck last logged with. Alternative: one setting that also presets the log forms.
9. **Owner decided:** the deck is called Astro Marseille, uses Astro's own line art (option 1), and has 80 cards including La Foundre and Le Consultant. Drawn by chance, Le Consultant reads as "this is about you".
10. **Changing deck never gives another free draw**, and guests always get the Astro deck.
