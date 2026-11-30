# Plan 4 Part 2b: paid readings by real readers — design

Status: draft for the owner's review, 30 Nov 2026. Builds on Part 2a (paid AI readings, merged 29 Nov) and the Stripe mode switch and queue sweep (merged 30 Nov).

## 1. Intent

A person can pay for a reading written by a real person, as the premium tier beside the instant AI reading. The readers are the owner and a few readers the owner invites and trusts (owner, 30 Nov). The owner stays in control of who reads and how they are paid. Every payment still ends in a delivered reading or a full refund.

## 2. Goals, non-goals, anti-goals

**Goals**
- A person chooses **"Any reader"** or **a specific reader** on Ask, pays, picks their cards, and gets a reading from a person within the deadline (owner, 30 Nov: "all 3" routes).
- Requests reach readers three ways (owner, 30 Nov):
  1. a chosen reader gets it first and accepts or passes;
  2. otherwise it waits in an **open queue** on the Desk, claimed by any reader;
  3. the owner or an admin can **assign or reassign** any request in the portal.
- If the chosen reader doesn't accept in time, the request **falls back to the open queue** (owner, 30 Nov). The person is told this before paying.
- **Reply checking is the reader's choice** (owner, 30 Nov): the two AI checkers screen the reply, or no check. Three guardrails (owner, 30 Nov):
  1. a free automatic check for contact details always runs;
  2. the owner can lock a reader to "always check", the default for new readers;
  3. readers set a default on the Desk and can change it per reply.
- **One follow-up question** per reading, included in the price, answered by the same reader (owner, 30 Nov).
- **Payouts are manual** (owner, 30 Nov). Astro records what each reader earns. The owner pays readers outside Astro (bank transfer or PayNow) and marks it paid. No Stripe Connect.

**Non-goals**
- Stripe Connect or automatic payouts (possible later without rebuilding).
- Reader photos or uploads.
- Messaging between the person and the reader beyond the one follow-up.
- Different prices per reader.
- Tax handling for readers' earnings: the owner handles it outside Astro.

**Anti-goals** (failure even if it works)
- A person paying and getting neither a reading nor a refund.
- A reader seeing the person's email, payment details or anything beyond their first name, question and cards; or the person seeing a reader's contact details.
- A request stuck with no one responsible.
- Staff in the portal seeing the question or the reading (as in Part 2a).

## 3. Constraints

- **Cloudflare Workers Free:**
  - 10 ms CPU and 50 outside calls per run;
  - no cron triggers (the account's 5 are used), so timing runs on the queue sweep;
  - 10,000 queue operations a day.
- **Neon** over HTTPS, compare-and-set updates, the `astro_web` / `astro_admin` grants.
- **Email:** Resend's free plan sends 100 emails a day, so reader alerts are batched (§5.7).
- **Owner rules:**
  - browser-only setup steps;
  - no secrets in the repo;
  - dates as "01 Jan 2016";
  - mockups approved before code;
  - merge only on "merge".

## 4. Approaches considered (owner chose A, 30 Nov)

- **A. Extend paid readings (chosen).** A reader reading is a `paid_reading` of kind `reader`. It shares checkout, card picking, refunds, emails and the 5-minute queue sweep, which enforces the accept window, holds and deadlines. One refund path for both kinds.
- **B. Separate reader-request tables.** Keeps reader logic apart, but duplicates status and refund handling, so two money paths could drift apart.
- **C. Durable Objects alarms for exact-time deadlines.** Precise, but a new kind of component to run and test, for precision that hours-long deadlines don't need.

## 5. How it works

### 5.1 Ask and pay

- Ask's "Real reader" option (shown "Coming soon" today) opens when `reader_reading_on_sale` is on and at least one approved reader is taking requests.
- The person chooses **Any reader** (default) or one of the readers taking requests, shown by display name, short bio and focus. Then they choose a spread and see the reader price from Pricing.
- Before paying, the person sees: "Usually within 48 hours. If [reader] can't take it within 12 hours, another of our readers will." The numbers come from settings.
- Checkout, Stripe mode, staff-only test mode, the question screen and the daily limit work as for AI readings. The reader daily limit is its own setting.
- **Who picks the cards** (owner, 30 Nov: readers can pick on the person's behalf). On Ask, the person chooses:
  - **"I'll pick my cards"** (default): after payment they pick from the sealed deck, as in Part 2a. The request reaches readers once the cards are picked, and the 7-day auto-pick still applies.
  - **"Let my reader pick"**: the request reaches readers straight after payment. The reader who accepts or claims it draws on the Desk before writing, in one of two ways (owner, 30 Nov):
    - **Astro's sealed deck:** the same face-down deck and picking screens as the person would use.
    - **Their own physical deck:** the reader records each position's card and whether it's upright or reversed, using the card chooser from My log.
  - The deck is sealed at payment either way. A sealed-deck draw stays verifiable, and the Verify page says who picked ("Picked by [reader] for you").
  - **Physical draws are labelled:** Astro can't verify a physical draw, so the reading says "Drawn by [reader] from their own deck", and the Verify page explains that this draw can't be checked. Ask tells the person before paying that their reader may use their own deck.
  - When the reader picks, the overall deadline counts from payment.

### 5.2 Statuses

Reader readings use the existing statuses where they mean the same thing, plus these:

| Status | Meaning |
| --- | --- |
| `offered` | Waiting for the chosen reader to accept, until `offer_until` |
| `reader_picking` | Held by a reader who is picking the cards (the person chose "Let my reader pick"); counts as part of the hold |
| `queued` | In the open queue; any reader can claim it |
| `claimed` | Held by one reader until `hold_until`; the reader is writing |
| `checking` | The reader sent it with AI screening; the checkers are reviewing |
| `ready` | Delivered (as Part 2a) |
| `follow_up` | The person asked their follow-up; waiting for the answer |
| `answered` | The follow-up is answered; the reading is complete |

Refunding and refunded are as in Part 2a. New refund reasons: `no_reader` (nobody delivered in time) and `follow_up_missed` (§5.6).

### 5.3 Claiming and holds

- **Accept or pass:** the chosen reader sees an offered request on their Desk. One compare-and-set update moves it to `claimed` (accept) or `queued` (pass).
- **Claim:** any reader taking requests sees `queued` requests oldest first. Claiming is one compare-and-set update, so two readers can't both claim the same one.
- **Timing** (settings, owner-editable):

  | Setting | Default | What it limits |
  | --- | --- | --- |
  | `reader_accept_hours` | 12 | How long the chosen reader has to accept |
  | `reader_hold_hours` | 24 | How long one reader holds a claimed request |
  | `reader_deadline_hours` | 48 | Overall delivery, from when the cards are picked |

- **Missed hold:** if a hold runs out, the request returns to the queue once, while the overall deadline allows. A second miss, or the overall deadline passing, refunds it in full (`no_reader`) and alerts the owner.
- **Releasing:** a reader can release a claimed request back to the queue. This counts as their miss.
- **Reader removed:** if a reader's role is revoked or they turn off "Taking requests", requests offered to them move to the queue. Requests they hold stay with them until the hold ends, unless the role was revoked, in which case they move to the queue at once.
- **Portal assign:** owner or admin, with a code, audited. Assigning sets `claimed` for the chosen reader with a fresh hold, within the overall deadline. The portal never shows the question.

### 5.4 Writing the reading

- **Picking first:** when the person chose "Let my reader pick", the claimed request opens on the draw screen, with a switch between "Astro's sealed deck" and "My own deck".
  - **Sealed deck:** the picking screens (Major Arcana, then the clarifiers for Three pairs).
  - **Own deck:** one row per position, each opening the My log card chooser (search, suit, upright or reversed). Each card can be used once. In Three pairs, positions take a Major Arcana card and clarifiers a Minor Arcana card, as in Astro's own Three pairs. One card can be any of the 78.
  - Writing opens once the cards are confirmed. They can't be changed after that, and releasing after picking keeps the cards for the next reader.
- **What the reader sees:** the person's first name (first word of their name), the question, the spread and the cards in position order, with Astro's meanings beside each card for reference. Never the email or payment details.
- **The writing form:** one text box per card position (one, or three pairs), plus a closing line. The limits are the same as AI readings (2,000 / 4,000 characters). A draft is kept on the server as the reader types.
- **Sending:**
  1. The contact-details check always runs: email addresses, phone numbers and web links are refused with the reason. No AI is involved.
  2. **"Check with AI" on (or locked on):** status `checking`. The two checkers (from two different companies, as in Part 2a) review the reply against the safety rules. They flag; they never rewrite. A flagged reply returns to `claimed` with the checkers' reasons, and the reader edits and sends again within the hold. If no AI service is available, the reply waits up to 30 minutes, then the reader is told and can send without a check, unless they're locked.
  3. **Off:** delivered at once (`ready`).
- On delivery the person is emailed "Your reading is ready". The reader's name shows on the reading.

### 5.5 Follow-up

- Within 7 days of delivery (`follow_up_days`), the person can ask one follow-up question, up to 500 characters, screened like the first question. The status becomes `follow_up`.
- The same reader answers within `reader_deadline_hours`, with the same checks as §5.4.
- If that reader misses it, the follow-up goes to the open queue for any reader, who sees the original reading.
- If nobody answers in time, the owner is alerted to assign one, and the person is emailed an apology (§9).

### 5.6 Refunds

These use the existing refund path (queue step `refund`, the reading's own Stripe mode):
- nobody delivered in time;
- the person's question is declined after payment;
- a manual refund from the portal;
- an amount mismatch.

A delivered reading isn't refunded automatically. "Report a problem" goes to the owner, as now.

**Cancelling while waiting:** until a reader accepts or claims it (`offered` or `queued`), the person can cancel from the progress screen for a full refund. Once a reader is writing, cancelling isn't offered.

### 5.7 Emails

| Who | When | Batching |
| --- | --- | --- |
| Chosen reader | A request is offered to them | Each time |
| Readers taking requests | New requests in the queue | At most one email per reader per hour ("3 new requests") |
| Reader | Hold ending in 2 hours; follow-up asked; reply flagged; request reassigned away | Each time |
| Person | Reading ready; follow-up answered; refunded; follow-up delayed (apology) | Each time |
| Owner | Request refunded because nobody delivered; follow-up unanswered; new reader profile to approve | Each time |

### 5.8 Earnings and payouts

- **Share:** a reader earns `reader_share_percent` (default 60) of the amount paid, rounded down to the cent. It's recorded when the reading is delivered, in the reading's currency. Changing the share affects only readings delivered afterwards.
- **Refunds:** a refund reverses the earning. If that earning was already paid out, the reversal is carried into the next month as a negative line.
- **Portal → Earnings** (owner):
  - each reader's unpaid total per currency for each month;
  - "Mark paid" asks for an optional note (for example "PayNow ref …") and your code, is audited, and emails the reader.
- **Desk → Earnings:** each reader sees their own lines and payouts.
- Test-mode readings earn nothing.

### 5.9 Reader profiles and settings

- **Profile:** display name (required, 2–40 characters), bio (up to 300 characters) and up to 3 focus tags from a fixed list (Love and relationships, Career and work, Personal growth, Family, Spiritual path, General guidance).
- **Approval:**
  - a new profile, or a change to one, waits for the owner's approval in the portal;
  - until approved, the reader can't be chosen, but can work the open queue;
  - while a change waits, the last approved version stays public.
- **Desk switches:** "Taking requests" and "Check my replies with AI" (the default for each reply).
- **Portal → Readers:** owner and admin see each reader's profile, status, misses and lock. The owner approves profiles and sets "Always check with AI", with a code, audited. New readers start locked.

### 5.10 Business details in the portal

The legal pages' details are filled in from the portal, not typed into the documents (owner, 30 Nov).

- **Portal → Site settings → Business details** (owner only, code required, audited):
  - business name, registration number (UEN), registered address;
  - Data Protection Officer name or role, and email.

  The existing support email is used as it is.
- **Tokens:** the legal documents in Portal → Text use `{business_name}`, `{business_uen}`, `{business_address}`, `{dpo_name}`, `{dpo_email}`, `{support_email}` and `{effective_date}` (the date the page was published). The app swaps them in when the page is shown.
- **Unfilled details:** an empty detail shows as "[not set]". Publishing a legal page that uses an empty detail is refused, with a list of what's missing.

### 5.11 Screens

| Screen | Where |
| --- | --- |
| Ask: AI or Real reader; Any reader or a reader's profile; who picks the cards; the timing note | App |
| Reader profile sheet (from Ask) | App |
| Progress for a reader reading: waiting for a reader, being written, checking, ready | App |
| Reading with the reader's name; Ask a follow-up; the follow-up and answer | App |
| Desk: Offered to you, Open queue, My readings, Earnings, Profile and switches | App (readers) |
| Desk: picking the cards for the person, when they asked | App (readers) |
| Desk: writing screen with cards and meanings, draft, check choice, flagged reasons | App (readers) |
| Site settings: Business details | Portal (owner) |
| Readers (profiles, approve, lock, misses) | Portal |
| Earnings and payouts | Portal (owner) |
| Orders: reader readings with assign or reassign | Portal (owner and admin) |
| Pricing: reader prices go on sale; reader timing and share settings | Portal (owner) |

### 5.12 Data

- **`paid_reading`:**
  - `kind = 'reader'`, with new statuses;
  - `chosen_reader_id`, `reader_id`, `offer_until`, `hold_until`, `deadline_at`, `misses`;
  - `reply` (jsonb: paragraphs, closing), `reply_checked` (boolean), `check_notes`;
  - `follow_up_question`, `follow_up_answer`, `follow_up_until`, `delivered_at`;
  - `picked_by` (`person` or `reader`) and `draw_source` (`sealed` or `reader_deck`); a physical draw's cards are stored on the draw session marked as reader-recorded, so Verify can tell them apart.
- **`reader_profile`:**
  - `user_id`, `display_name`, `bio`, `focus`;
  - `approved` fields and `pending` fields;
  - `taking_requests`, `check_default`, `check_locked`, `updated_at`.
- **`reader_earning`:** reading, reader, currency, amount (minor units), kind (`earned` or `reversed`), month, `payout_id`, `created_at`.
- **`reader_payout`:** reader, currency, month, total, note, `paid_by`, `paid_at`.
- **Settings:**
  - `reader_accept_hours`, `reader_hold_hours`, `reader_deadline_hours`, `follow_up_days`;
  - `reader_share_percent`, `reader_per_person_per_day`;
  - `business_name`, `business_uen`, `business_address`, `dpo_name`, `dpo_email`.

  The existing `reader_reading_on_sale` is reused.
- **Grants:**
  - **`astro_web`:** reads and writes what the app needs.
  - **`astro_admin`:** may see reader readings' status, timing, reader and amount, but not the question, reply or follow-up (as in Part 2a); and may read and write earnings, payouts and profile approval.

### 5.13 Security

- **Desk access:** every Desk route checks an active reader role and accepted guidelines.
- **Reader visibility:** a reader can only read requests offered to them, in the open queue, or claimed by them. Queue items show the question only after claiming. Before that, a reader sees the spread, the first name and the time left.
- **Changes:** claims, accepts, passes, sends and releases are compare-and-set updates. They are rate-limited per reader.
- **Portal actions:** owner and admin actions (assign, reassign, approve, lock, mark paid) need a code and are audited.
- **Person and reader stay apart:** the person and the reader never learn each other's email. Replies are checked for contact details.
- **Cost:** sweep work stays within 20 readings a run and 10 ms CPU, as now.

## 6. Setup in the browser

None beyond Part 2a. Reader prices are set on the existing Pricing screen (Test and Live tabs). The owner invites readers through the existing reader invitation. After the build:
- approve profiles;
- set prices;
- turn on `reader_reading_on_sale`.

## 7. Testing

- **Database tests:**
  - every status change and its compare-and-set;
  - two readers claiming at once;
  - the accept window, holds, misses and deadline in the sweep;
  - the contact-details check;
  - the checkers' flag and resend;
  - the follow-up;
  - earnings and reversals;
  - payouts;
  - grants (portal can't read the question, reply or follow-up).
- **Browser tests** against the local stand-ins:
  - choosing a reader → accept → write → delivered;
  - the chosen reader passes → open queue → another claims;
  - a hold runs out → queue → refund;
  - a follow-up;
  - Desk earnings;
  - portal assign and mark paid;
  - the layout rules at 360, 768 and 1280 px.

## 8. Left to the builder

- Exact wording (through the copy catalogue).
- Query shapes and indexes.
- How Desk drafts are saved: debounced saves, at most one every 5 seconds.

## 9. My calls for the owner to check

1. **Hold inside a deadline:** one reader holds a request for 24 hours, within an overall 48 hours, so a missed hold leaves time for another reader.
2. **Card picking:** the person picks cards right after paying. Readers get the request only after picking.
3. **Earnings:** 60% of the amount paid, recorded at delivery, reversed on refund, nothing for test-mode readings.
4. **Missed follow-up:**
   - it goes to the open queue, then to you to assign;
   - the person gets an apology email, but no automatic refund (the follow-up is included, not sold separately);
   - you can still refund manually.
5. **Queue privacy:** readers see the question only after claiming, so it isn't spread across readers who don't take it.
6. **Profiles:** text only, approved by you, focus tags from a fixed list.
7. **Email batching:** queue alerts are batched hourly to stay inside Resend's free daily limit.
8. **Cancelling:** the person can cancel for a full refund until a reader takes the request.
9. **Reader picking:** a reader's pick counts as part of their 24-hour hold. Picked cards stay picked if the request is released or reassigned.
10. **Physical deck:** disclosed on Ask ("may use their own deck") rather than a separate opt-in for the person, and labelled on the reading and Verify page. Reversals in a physical draw are as the reader records them; Astro's reversal rate applies only to its sealed deck.
11. **Business details:** owner only, and publishing a legal page that uses an empty detail is refused.
12. **AI services down:** if no AI service is available for a reply the reader wanted checked, they can send without the check after 30 minutes, unless they're locked to "always check".

## 10. Before real money

- Publish the real Terms, Privacy notice and Refund policy, extended for reader readings (the drafts cover AI readings only).
- Readers' agreements with the owner (payment, confidentiality) are outside Astro.
