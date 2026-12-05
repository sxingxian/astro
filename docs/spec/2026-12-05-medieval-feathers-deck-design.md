# Medieval Feathers Tarot alongside Astro's deck

Status: draft for the owner's review (5 Dec 2026). Mockups: canvas page "Medieval Feathers deck (5 Dec)", boards F1–F8 (Part A) and B1–B6 (Part B), in the Orbit look. Nothing is built until the owner approves this and the calls in §9.

Owner decision (5 Dec, second request): Medieval Feathers can be **selected instead of the default deck** (Astro's current deck) for Astro's own draws, with the deck's images. That is Part B below, which still needs a signed licence before it ships.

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
- **Part B, only with a written licence:** Medieval Feathers as a second *digital* deck for Astro's own sealed draws, with the real artwork. Not designed in detail here; §8 lists what the licence would have to cover. If the owner wants Part B, the next step is a permissions request to Blue Angel Publishing, not code.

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
- Medieval Feathers in Astro's free daily, three-pairs, seasonal or paid sealed draws (that is Part B).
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

- **Account → Your deck** (new row): "Astro deck (default)" or "Medieval Feathers". Saved on the user (`user.deck`). Board F1. In Part A it presets the own-deck logs; once Part B is on, the same one setting also chooses the deck for Astro's own draws. One setting, not two.
- **Log a draw** (own deck, board F2), a reader's **Record a reading** (board F6) and a reader's **own-deck pick** for a request: a Deck row at the top, preset from My deck. Changing deck after choosing cards clears only cards the new deck doesn't have (the two extras, when switching back to Astro).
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
- `user.deck` text not null default `astro`.
- No new tables. Own-deck validation (`ownDecks`) takes the deck and checks cards against that deck's 78 or 80.

### 5.8 Security and speed

- Deck ids are a fixed list checked by zod and by database checks; card ids are checked against the chosen deck on the server, never trusted from the browser.
- Titles are portal text, so they pass the existing text rules (length, no hidden characters, no links) and are rendered as text, never HTML.
- Deck data is a few KB, loaded with the card chooser chunk only; no new requests, nothing on the landing page.

## 6. Setup in the browser

After deploy: Portal → Card library → Decks, turn Medieval Feathers on, compare each title and numeral with the printed cards, publish. Check the two new meanings in Card library → Meanings (English and 中文). DEPLOYMENT.md gets a §30 with these steps.

## 7. Testing

- Unit: deck validation (80 cards, extras only in trump spaces, no duplicates, Astro deck rejects extras); title lookup with overrides; accent-free search.
- API: own-deck log, reader log and reader pick with each deck; a forged deck or card id is refused.
- Prompts: alias and deck line present only for Medieval Feathers draws.
- Browser: log a three-pairs draw with La Foundre, read it back, share image, Patterns count.

## 8. Part B: Medieval Feathers instead of the default deck (needs a licence)

The owner wants people to be able to choose Medieval Feathers instead of the Astro deck for Astro's own draws, showing the deck's images (5 Dec). The images on the publisher's shop page are © Blue Angel Gallery Pty Ltd, so Part B ships only with a signed licence, and the images come from the publisher's own files under it. Astro never copies them from the shop page and never loads anything from the publisher's website. Until then, the art spaces on boards B1–B6 are labelled placeholders.

### 8.1 What the licence must cover
- All 80 card images and the card back in a paid web app, for free and paid digital draws, worldwide, in English and Chinese.
- Share images people post publicly (or not: §8.5 handles both).
- Image size, storage, and any protection required.
- The credit line, and any approval of screens.
- Guidebook text and feather meanings: not needed. Astro's meanings stay.
- Fee or royalty, the end date, and what happens to saved readings after the end.

### 8.2 Choosing the deck (B1, F1)
- Account → Your deck: Astro deck (default) or Medieval Feathers, each with a sample card. Offered only while the portal switch is on (§8.6).
- It applies to the daily card, Three pairs, seasonal spreads and AI readings, and presets own-deck logs.
- A change counts from the next draw. Today's card stays as drawn, and changing deck never gives another free draw: the one-draw-a-day rule is per spread, not per deck.
- Today shows the deck's card back and a "Medieval Feathers" tag with "Change deck" (B1).
- Guests always get the Astro deck; choosing a deck needs an account.
- Real readers' readings are unchanged: readers draw from their own decks (Part A).

### 8.3 The sealed draw (B2, B3, B4)
- `draw_session.deck` is set when the draw starts, from `user.deck`, and never changes after.
- The server shuffles that deck's cards: 80 for one card and seasonal spreads; for Three pairs, the trump pool is 22 + La Foundre + Le Consultant (24) and the Minor pool is 56.
- The fingerprint covers the deck id and the card list, so "Check this shuffle" proves which deck was shuffled (B2: "Sealed · Medieval Feathers · 80 cards").
- The fan, edge sliding and keyboard are unchanged; the backs are the deck's licensed back.
- Reveal (B3, B4): the licensed art on a light face with gold trim, the deck's number and title, Astro's name below, Astro's meaning, and the credit line under the cards.

### 8.4 Art files
- 81 images (80 fronts, 1 back), uploaded by the owner in the portal (B6). Accepted: WebP, PNG or JPEG, up to 2 MB, at least 600 px wide; the server checks the file's real type and size, not its name.
- Stored in a Cloudflare R2 bucket (free tier) and served from Astro's own image address on a custom domain, cached at the edge, so no Worker runs per image (fits Workers Free). Hotlink protection allows only Astro's own pages.
- The app loads the small size for thumbnails and the large size for reveals, lazily, and shows Astro's own face if an image fails.
- The images never go to an AI service; AI readings get the card names and Astro's meanings only.

### 8.5 Share images (B5)
- The portal setting "The licence allows the art in share images" decides. If ticked: the art and the credit line. If not: Astro faces with the deck's titles (F7).

### 8.6 Portal (B6)
- Card library → Decks → "Medieval Feathers for Astro's draws" (owner only, audit-logged): licensed by, licence end date, credit line, the share-image tick, an upload grid showing every one of the 81 images as Uploaded or Missing, and the switch "Let people choose it".
- The switch can't be turned on until all 81 images, the end date and the credit line are in.
- Turning it off, or the end date passing (checked on every draw), moves everyone back to the Astro deck from their next draw. Past readings keep their cards and titles but show Astro's faces. Images are deleted from storage when the owner presses "Remove art".

### 8.7 Data
- Part A's columns cover it (`user.deck`, `draw_session.deck`). New: a `deck_art` table (deck, card id, size, storage key, uploaded by, uploaded at) and deck settings (on, licensed by, end date, credit line, share allowed) in the existing site settings. Migration 0022, after Part A's 0021.

### 8.8 Build order
1. Part A (no licence needed).
2. Owner sends the permissions request to Blue Angel Publishing (their Contact page) with §8.1.
3. Only after a signed licence: Part B as its own pull request, with the files from the publisher.

## 9. My calls for the owner to check

1. **Part A first, Part B only after a signed licence.** The owner wants Part B (5 Dec); the code can be prepared, but it isn't switched on, and no art is uploaded, without the licence.
2. **Claude writes original meanings** for La Foundre and Le Consultant (needed for AI readings). Alternative: no AI reading for draws containing an extra.
3. **Le Consultant is logged as a drawn card**; significator use goes in notes. Alternative: a separate "Set aside as the person" slot on every spread.
4. **Deck title first** on card faces, Astro name below. Alternative: Astro name first.
5. **No feathers in the app.** Alternative: a free-text "Feather" field beside notes (the person's own words, never pre-filled).
6. **The landing page doesn't name the deck.** At most "Log draws from your own deck, Marseille-style included", to avoid suggesting an endorsement.
7. **Readers' cards don't show their deck** on the Ask page; the deck shows only on readings drawn from it.
8. **One "Your deck" setting** for both Astro's draws and own-deck logs. Alternative: two separate settings.
9. **Both extras are in the sealed Medieval Feathers deck**, including Le Consultant (drawn by chance it reads as "this is about you"). Alternative: leave Le Consultant out of random draws (79 cards).
10. **Changing deck never gives another free draw**, and guests always get the Astro deck.
