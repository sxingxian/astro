# Medieval Feathers Tarot alongside Astro's deck

Status: draft for the owner's review (5 Dec 2026). Mockups: canvas page "Medieval Feathers deck (5 Dec)", boards F1–F8. Nothing is built until the owner approves this and the calls in §9.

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

- **Account → My deck** (new row): "Astro deck · 78 cards" or "Medieval Feathers · 80 cards". Saved on the user (`user.deck`). Board F1.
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

## 8. Part B, only with a licence

What a licence from Blue Angel Publishing (and Llewellyn for the US edition) would need to cover before any design work:
- Showing all 80 card images in a paid web app, for free and paid digital draws, in Singapore and worldwide, English and Chinese.
- Share images people post publicly.
- Image size and quality, where the files are stored, and protection required.
- Credit line wording, and any approval of screens.
- Whether guidebook text or feather meanings may be used (expect no; Astro's meanings stay).
- Fee or royalty, term, and what happens to saved readings if the licence ends.

If granted, a separate design covers: whether sealed draws can use 80 cards, the fingerprint including the deck, and the art as static files in the app's build (no Worker per image, within Workers Free).

## 9. My calls for the owner to check

1. **Part A only for now**, Part B only after a written licence. Owner may also choose to send the permissions request now.
2. **Claude writes original meanings** for La Foundre and Le Consultant (needed for AI readings). Alternative: no AI reading for draws containing an extra.
3. **Le Consultant is logged as a drawn card**; significator use goes in notes. Alternative: a separate "Set aside as the person" slot on every spread.
4. **Deck title first** on card faces, Astro name below. Alternative: Astro name first.
5. **No feathers in the app.** Alternative: a free-text "Feather" field beside notes (the person's own words, never pre-filled).
6. **The landing page doesn't name the deck.** At most "Log draws from your own deck, Marseille-style included", to avoid suggesting an endorsement.
7. **Readers' cards don't show their deck** on the Ask page; the deck shows only on readings drawn from it.
