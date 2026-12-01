# Plan 5 Part 3: better readings

Status: draft for the owner's approval, 1 Dec 2026. Owner decisions (1 Dec): keep "Challenge this reading"; the portal sets it to **free**, **a small fee** or **off**; reader reviews are **stars plus an optional short comment**, and the portal can turn comments on or off for everyone and remove or keep any one comment. Mockups: canvas page "Plan 5 · Better readings (1 Dec)", screens B1–B7.

## 1. Intent

Plan 5's goal "better readings". Two complaints from the market-gaps analysis (gaps #3 and #6):

- **AI readings feel generic and flattering.** Astro's AI already reads only the cards drawn, with Astro's meanings, checked twice. "Challenge this reading" adds the strongest other way to read the same cards, so the person weighs both and decides. It fits "for reflection, not certainty".
- **People can't trust reader reviews elsewhere.** Astro's reviews come only from people who received a reading from that reader, one per reading, so the stars mean something when choosing a reader.

## 2. Goals, non-goals, anti-goals

**Goals**

- **Challenge this reading** under a finished AI reading (Ask readings and own-deck AI readings): one challenge per reading, in the mode the portal sets: **Free**, **Paid** (price per currency set in the portal) or **Off**.
- **Reviews of real readers:** after a reader reading is delivered, the person can give 1–5 stars and, when comments are on, a short comment (up to 280 characters). One review per reading, within 30 days of delivery.
- Reviews show on each reader's card in Ask (average and count) with a "Read reviews" list; readers see theirs on the Desk and can report one.
- Portal: challenge mode and price on **Pricing**; a new **Reviews** page to remove or restore comments and to turn comments on or off for everyone.

**Non-goals**

- No challenge of a real reader's reading (it would undercut readers; reviews are their feedback).
- No reviews of AI readings.
- No replies from readers under reviews.
- No editing a review after posting (the person can delete theirs).

**Anti-goals**

- A challenge that can be repeated until the person hears what they want.
- A challenge that breaks the safety rules or reads cards that weren't drawn.
- A review that isn't from a real, delivered reading; a reader able to delete or bury reviews.
- Comments that carry contact details, links or names that let people deal off Astro.

## 3. Constraints

- Cloudflare Workers Free (10 ms CPU); AI work runs in the existing queue (astro-readings) as now.
- Stripe Checkout for paid challenges, test and live modes as today.
- Security first: every route checks ownership; portal actions are audit-logged and role-checked.
- Wording editable in the portal; dates as "01 Jan 2016".

## 4. Approaches (my calls; the owner handed over the how)

**Where a challenge lives**

- **A. A challenge row attached to the AI reading (chosen).** Table `reading_challenge` keyed by the paid reading: status, the challenge text, and payment fields when paid. The existing queue writes and checks it with the same writer and two checkers. One row per reading is the "once" rule, held by the database.
- B. A second paid reading of kind "challenge". Reuses checkout fully but muddles orders, earnings, the Journal and the "once" rule.

**Paying for a challenge**

- **I. Stripe Checkout with its own price, like readings (chosen).** A new product `challenge` in the price table, synced to Stripe from the Pricing page; the webhook marks the challenge paid and queues it; automatic refund if it can't be written.
- II. Charge the saved card off-page. Astro doesn't keep cards; not possible without a bigger change.

**Keeping comments clean**

- **1. Block links, email addresses and phone numbers when posting, and let the owner remove the rest (chosen).** Free, instant, and the portal has the final say.
- 2. Send every comment to an AI checker. Costs money per review and adds a wait; the owner can still remove anything.

## 5. How it works

### 5.1 Data (migration 0016)

- `reading_challenge`: `paid_reading_id` (primary key, references paid_reading, cascade), `status` (`awaiting_payment`, `writing`, `ready`, `failed`, `refunding`, `refunded`, `expired`), `draft` jsonb (paragraphs and closing question), `amount_minor`, `currency`, `stripe_session_id`, `payment_intent`, `paid_at`, `created_at`, `updated_at`. Free challenges have no payment fields.
- `price.product` gains `challenge` (one price per spread and currency, as readings).
- `reader_review`: `paid_reading_id` (primary key, references paid_reading, cascade), `reader_id`, `user_id` (both reference user, cascade), `stars` (1–5), `comment` (≤ 280, nullable), `comment_status` (`shown`, `removed`), `reported_at`, `removed_by`, `created_at`.
- Settings: `challenge_mode` (`off` | `free` | `paid`, default `free`), `review_comments_on` (default `true`).

### 5.2 Challenge this reading (screens B1, B2)

- Under a ready AI reading: a box "See it another way" with one line ("The strongest other way to read the same cards. You decide which fits.") and a button: **Challenge this reading** (Free), **Challenge this reading · S$2.00** (Paid), nothing (Off).
- Free: tapping queues it at once. Paid: Stripe Checkout, back to the reading, then it's queued.
- While writing: "Writing another view…" (the reading page refreshes as it does for readings).
- Ready: a section **Another way to read these cards** below the reading, with its paragraphs and a closing question, labelled "Written by AI, checked by two others". The button is gone: one per reading.
- The writer gets the question, the cards with Astro's meanings, and the original reading, and is told to give the strongest honest alternative reading of the same cards, not a contradiction for its own sake, with the same safety rules. Both checkers check it as they check readings (cards, meanings, safety), plus that it differs from the original.
- Can't be written (checks fail twice, or the question is declined): free → "Couldn't write a challenge this time." and the person may ask once more after an hour; paid → refunded automatically, same message plus "You've been refunded."
- Counts towards the AI daily spending cap. If the cap is reached: free → "Challenges are paused for today." Paid → not offered until tomorrow.
- Mode changes in the portal apply to readings without a challenge yet; a challenge already asked for finishes.

### 5.3 Reviews (screens B3–B5)

- On a delivered reader reading (status `ready` or after the follow-up), for 30 days: **How was this reading?** five star buttons, then (when comments are on) "Add a few words (optional)", 280 characters, and **Post review**. Note: "Shown with your stars on [Reader]'s profile, without your name."
- Refused when posting: a link, an email address or a phone number ("Please leave out links and contact details."), or hidden characters.
- After posting: "Thanks. Your review is on [Reader]'s profile." with **Delete my review**.
- In Ask, each reader card shows **★ 4.8 · 12 reviews** once the reader has 3 or more reviews (before that: "New reader"), and **Read reviews** opens a sheet: average, count, and the newest shown comments with their stars and month ("Verified reading · Nov 2026"). Stars without comments count in the average.
- Comments off (portal): new reviews are stars only; existing comments are hidden everywhere until comments are on again.
- Desk: readers see their reviews (stars, shown comments, date) and can **Report** one with a reason (180 characters). Reported reviews are marked in the portal; reporting doesn't hide anything.
- Deleting an account deletes its reviews. Reviews are in "Download my data".

### 5.4 Portal (screens B6, B7)

- **Pricing → Challenge this reading:** Off / Free / Paid; with Paid, a price per spread and currency (SGD and USD), saved and synced to Stripe like reading prices. Advice under the field: "Stripe keeps about S$0.50 plus 3.4% of each payment, so fees under S$2 lose much of their value." Owner and admin (`pricing.edit`).
- **Reviews** (new page, owner, admin, moderator): list newest first with reader, stars, comment, date, and a "Reported" mark with the reason; filter All / Reported / Removed. **Remove comment** / **Restore comment** (stars always stay). A switch at the top: **Show comments** (owner and admin only). Every action is audit-logged.
- Dashboard: no change.

### 5.5 Desktop

Same screens in the two-column layout; the reviews sheet is a side panel at 1024 px and wider.

### 5.6 Wording

New keys under groups "Challenge" and "Reviews", editable in the portal.

## 6. Setup in the browser

- After merge, optional: Portal → Pricing → Challenge this reading (Free by default). For Paid, enter prices and **Save and sync to Stripe** (test mode first).
- Portal → Reviews → Show comments is on by default.

## 7. Testing

- Challenge: once per reading (a second request is refused); off/free/paid modes; paid checkout → webhook → written; failure → free retry after an hour, paid refund; cap reached; never on reader readings; the writer prompt carries the original reading and no personal details.
- Reviews: only the buyer of a delivered reader reading, within 30 days, once; links, emails and phone numbers refused; average hidden under 3 reviews; comments off hides comments; removed comments hidden; report marks without hiding; account deletion removes reviews; reviews in the download.
- Portal: role checks, audit entries, remove/restore, comments switch.
- Browser tests at 360 and 1280 for B1–B7.

## 8. Left to the builder

- Exact queue message shape for challenges (reuse the step pipeline).
- Layout details within the mockups.

## 9. My calls for the owner to check

1. A challenge is once per reading in every mode; a free one that fails may be asked again once, after an hour.
2. Paid challenges use Stripe Checkout and are refunded automatically if they can't be written.
3. I recommend a fee of at least S$2 / US$2: Stripe's per-payment charge makes smaller fees mostly fees.
4. Comments are checked for links and contact details when posted, not by an AI; you remove anything else.
5. A reader's average shows from 3 reviews, so one early review doesn't define them.
6. People can delete their own review but not edit it; readers can report but never delete.
7. Reviews of a reader are anonymous to everyone, including the reader; you can see who wrote one only in the database.
