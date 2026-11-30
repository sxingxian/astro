# Plan 5 Part 2: trust

Status: draft for the owner's approval, 30 Nov 2026. The owner approved the scope from a drawing on 30 Nov ("nothing needs to change. proceed"): delete one reading, a stronger "Private reading" switch, "Download my data", the free-forever promise, and new day totals. "Private reading mode" (a draw that isn't saved) was dropped with the owner's agreement. Mockups: canvas page "Plan 5 · Trust (30 Nov)", screens T1–T5, https://claude.ai/artifact/BFRgaSVWbDGULjyxKX9gC9#page-p5t.

## 1. Intent

Plan 5's goals include "trust and sharing". People ask tarot about health, love and money, and apps in this space often keep everything, show ads, or move free features behind a paywall later (market gaps #1 and #8). Part 2 makes Astro's answer visible and true:

- **A promise** that today's card stays free, with no ads and no tracking scripts, written where people can find it.
- **Control over their own data:** delete one reading, keep a reading private, and download everything.
- **Counts the owner can watch** to see whether Plan 5 is working, made from totals only, never from tracking people.

Later parts: Part 3 better readings ("Challenge this reading", verified reader reviews); Part 4 Simplified Chinese and seasonal spreads.

## 2. Goals, non-goals, anti-goals

**Goals**

- **Delete this reading** on a saved free reading (one card or three pairs): its cards, notes and check-in are removed for good. Today's free draw stays used if today's reading is deleted.
- Own-deck draws keep their existing delete (Part 1). Paid readings can't be deleted one by one (see 5.2).
- The **"Private reading"** switch keeps doing what it does (left out of Patterns) and now also: no Share button on that reading, and left out of "Download my data" unless the person ticks "Include private readings".
- **Download my data** on Account → Privacy: one file with the account details, every free and own-deck reading (cards, question, notes), check-ins, and paid readings (question, reading text, price, status).
- **The Astro promise:** a short page in the app (from Account and the bottom of Today) and a section on the landing page. The owner edits its wording in the portal like any other text.
- **New totals on the portal dashboard** for Plan 5: people coming back, guest draws, own-deck logs, share images made, paid readings bought, data downloads, readings deleted.

**Non-goals**

- No draw that isn't saved ("private reading mode"; dropped 30 Nov).
- No encryption of notes inside the app. Neon already encrypts stored data; encrypting each note in the app would cost CPU on the free plan and break Patterns.
- No outside analytics (Google Analytics, Plausible, Cloudflare Web Analytics beacons).
- No deleting paid readings one at a time in Part 2.

**Anti-goals** (failure even if it works)

- A promise that isn't true. Every line must match what the code and the privacy notice say.
- Counts that can be traced back to a person: no user ids, IP addresses or device ids in any count.
- A deleted reading that comes back (in Patterns, the Journal, exports, check-ins, share images or the portal).
- Deleting today's reading giving a second free draw.

## 3. Constraints

- Cloudflare Workers Free: 10 ms CPU per request. The data download must not be built in one request.
- Database updates run in astro-api's Cloudflare build; instructions to the owner are browser-only.
- Security is top priority: every new route checks the signed-in person owns the data; mutations use the existing `mutation()` guard (origin and fetch-site checks).
- The promise and the privacy notice must agree. The privacy notice is still with the lawyer, so the promise's default wording stays factual and the owner reviews it with the lawyer (section 6).
- Dates as "01 Jan 2016".

## 4. Approaches considered (my calls; the owner handed over the how)

**Download my data**

- **A. The browser builds the file from pages (chosen).** The app asks the API for the data 50 readings at a time and joins the pages into one file on the phone. Each request stays small, so the 10 ms limit is never at risk, and nothing is stored on the server.
- B. The API builds the whole file in one request. Simpler, but a long Journal could pass the CPU limit, and the person would see an error with no way round it.
- C. Email a download link. Needs file storage and an expiring link; slower, and the file would sit on a server.

**Counts**

- **1. Count from tables Astro already has, plus one table of day totals (chosen).** Most numbers come from existing rows (readings, own-deck logs, paid readings, guest draws). Things Astro doesn't otherwise store (share images made, data downloads, readings deleted) add one to a day total: day, name, number. No person is recorded.
- 2. Outside privacy-friendly analytics (Plausible, Cloudflare Web Analytics). Adds a third party, which the promise says Astro doesn't have.

**Deleting a reading while keeping today's draw used**

- **I. Keep an empty marker (chosen).** The reading's cards, notes and check-in are deleted; what stays is the day, the spread and that it was deleted. The daily limit keeps working with the rules it has now.
- II. Delete the row and keep a separate "draws used" table. Two places to keep in step, and every daily check changes.

## 5. How it works

### 5.1 Data

Migration 0015:

- `draw_session.status` may also be `deleted`. A deleted reading keeps `id`, `user_id`, `kind`, `spread`, `local_day`, `time_zone`, `created_at`, and gains `deleted_at`. Its `draw_deck` rows, `reading_note`, `check_in` and `question` are removed in the same statement.
- Every reader of readings already filters `status = 'complete'` (Journal, Patterns, Today's recent list, reading page, check-ins, dashboard). Tests pin that a deleted reading appears in none of them.
- New table `daily_count (day date, name text, n integer, primary key (day, name))`. Names: `share_image`, `data_download`, `reading_deleted`. Only the app's database user can write it; the portal reads it.

### 5.2 Delete this reading (screen T2)

- Shown under a saved free reading (`kind = daily`, status `complete`), below the notes, as "Delete this reading". Asking twice, inline (as for own-deck draws): "Delete this reading? Its cards, notes and check-in go too. This can't be undone." → **Delete**.
- `POST /api/reading/:id/delete`: the reading must be the person's and `kind = daily`. One statement deletes decks, note and check-in, clears the question and sets `status = 'deleted'`, `deleted_at = now()`. Adds one to `reading_deleted`. Afterwards the app goes to the Journal.
- **Today's reading deleted:** Today shows "You deleted today's reading. Your next free draw is tomorrow." in place of the draw button, for that spread.
- **Paid readings** are not deletable one by one: they're the record of a payment (refunds, reader earnings). Their page says nothing new; deleting the account still removes them, as today. Own-deck draws keep Part 1's delete.
- Guests' draws aren't saved to an account, so they have no delete.

### 5.3 Private reading switch (screen T2)

- Wording under the switch: "Left out of Patterns, your download and share images."
- A private reading has no **Share this draw** button (reading page, own-deck page). Paid readings have no switch and are unchanged.
- The switch works on own-deck draws too (they show the same notes block).

### 5.4 Download my data (screen T3)

- Account → Privacy: **Download my data**, with "Your readings, notes, check-ins and paid readings, as one file." and a tick **Include private readings** (off).
- The app calls `GET /api/export?part=…&cursor=…` until each part is done: `account` (email, name, time zone, joined), `readings` (free and own-deck: date, spread, kind, question, cards with position and orientation, notes, private, check-in answer), `paid` (date, kind AI/reader, spread, question, status, price and currency, reading text and follow-up). 50 rows a page, oldest first.
- Never in the file: password, sessions, two-step secrets, Stripe ids, shuffle salts, reader names other than the first name shown in the app, internal ids.
- The file is `astro-data-YYYY-MM-DD.json`, saved through a temporary link; nothing is stored on the server. When the last page arrives, the app tells the API once (`POST /api/export/done`) and that adds one to `data_download`.
- The export route answers only same-site requests (`Sec-Fetch-Site: same-origin`, as the reader log export does) and only for the signed-in person.
- While downloading: "Getting your data… 120 readings so far". On failure: "Couldn't get everything. Try again." and no partial file.

### 5.5 The Astro promise (screen T1)

- In the app: `/promise`, linked from Account (above Privacy) and a small link at the bottom of Today ("The Astro promise"). Guests can open it.
- On the landing page: a section "The Astro promise" above the footer, and a footer link to it. Same wording, from the same copy keys.
- Default wording (owner edits in the portal; lawyer to check, section 6):
  - "Today's card is free, every day, for good."
  - "No ads, and no ad or tracking scripts."
  - "Your readings aren't sold or shared. AI services get your question and cards, never your name or email."
  - "Download or delete your data whenever you like."
  - "Paid readings have a fixed price, and you're refunded if they aren't delivered."
- Each line links to where it's true where that helps ("Download or delete" → Account → Privacy).

### 5.6 Portal counts (screen T4)

- Dashboard gets a second row of tiles, "Plan 5", for the same range switch (Today / Last 7 days):
  - **Coming back:** signed-in people who did a reading in the range and had another on an earlier day in the 7 days before.
  - **Guest draws:** completed guest readings.
  - **Own-deck logs:** own-deck draws saved.
  - **Share images:** images made with Share or Save (day total).
  - **Paid readings bought:** paid readings past payment, with "AI · reader" split.
  - **Data downloads** and **Readings deleted** (day totals).
- Counting a share image: when the sheet saves or shares an image, the app sends `POST /api/count/share` with no body. The API adds one to the day total. The app sends at most one count per image made; guests count too. The number is for the owner's trend only.

### 5.7 Desktop

Same screens in the two-column layout. The promise page is a single column, 640 px wide.

### 5.8 Wording

New keys under groups "Privacy" and "Promise", editable in the portal. Dates use formatDate.

## 6. Setup in the browser

- After merge: none required. The migration runs in astro-api's build.
- Before launch: the owner shows the promise wording to the lawyer with the privacy notice, then edits it in **Portal → Text → Promise** if needed and publishes. The landing page picks it up on its next build.

## 7. Testing

- Database tests: delete marks the reading deleted, removes decks, note and check-in, refuses other people's and non-daily readings; a deleted reading is in no Journal, Patterns, recent list, check-in list or dashboard count; deleting today's reading keeps the daily draw used (a new draw is refused).
- Export: pages are complete and in order; private readings only when asked; no secret fields (a test lists every key in the file); other people's data never appears; cross-site requests refused.
- Counts: each total matches seeded data; `daily_count` holds no user id (schema test).
- Browser tests: delete flow and Today's message; private reading has no Share; download produces a JSON file with the readings; promise page reachable from Account and Today; landing section and footer link; dashboard tiles; layout at 360 and 1280.

## 8. Left to the builder

- Exact JSON field names (stable, documented at the top of the file in a `about` field).
- Layout of the dashboard row (reuse the existing tiles).

## 9. My calls for the owner to check

1. Paid readings can't be deleted one by one (they're payment records); deleting the account still removes them.
2. A deleted reading leaves an empty marker (day and spread) so today's free draw stays used.
3. "Download my data" is a JSON file: complete and machine-readable, as privacy law expects, but not meant for reading by eye (the Journal is for that).
4. Private readings are left out of the download unless "Include private readings" is ticked, so the file is complete when the person wants it to be.
5. The share-image count is a plain day total that anyone's browser can add to; it can be inflated by someone determined, which only affects the owner's trend line.
6. The promise says "no ad or tracking scripts" rather than "nothing from anyone else", because sign-up uses Cloudflare Turnstile and payments use Stripe.
