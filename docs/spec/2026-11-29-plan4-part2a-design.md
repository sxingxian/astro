# Plan 4 Part 2a: paid AI readings — design

Status: approved by the owner with changes (29 Nov 2026): no price bounds beyond Stripe's own, prices sync to Stripe from the portal.
Builds on: `2026-11-24-astro-design.md` (product decisions), `2026-11-27-plan4-part1-design.md` (Ask tab, layout, fan picker), `2026-11-27-free-plan-architecture-design.md` (Workers Free, `astro-api`), the AI settings in the admin portal (Plan 3).

## 1. Intent

Astro starts earning. A signed-in person brings one question, pays, picks their cards from a sealed deck, and gets a reading written by one AI and checked by two others from different companies. If Astro can't deliver a reading that passes the checks, the money goes back automatically. There are no readers yet, so paid readings by real readers (requests, reply checking, payouts) are Part 2b, designed when a reader is ready.

**The promise to the person paying:** every payment ends in either a checked reading or a full refund, with no one at Astro having to step in.

## 2. Goals, non-goals, anti-goals

**Goals**

- The Ask tab works end to end for AI readings: question (up to 280 characters), spread (One card / Three pairs), price, pay, pick, progress, reading.
- Payment through Stripe's hosted Checkout page. Currency from the person's country: **SGD in Singapore, USD everywhere else** (owner, 29 Nov).
- **Prices set in the portal** (owner, 29 Nov): one amount per spread per currency for AI readings. The real-reader prices sit on the same screen, not on sale until Part 2b.
- The reading runs in the background through a **Cloudflare Queue**, one step per run (owner chose approach A, 29 Nov).
- The existing cross-check: a writer and two checkers from three different companies, each role with a main service and fallbacks. A flagged reading is revised once. If it still fails, the person is refunded.
- Automatic, full refunds whenever a reading can't be delivered. Manual refunds from the portal.
- Paid readings live in the Journal next to daily draws, with "How this was checked" and the shuffle verification.
- Emails: "Your reading is ready" and "You've been refunded". Stripe sends the payment receipt.

**Non-goals (Part 2b or later)**

- Readings by real readers, the request queue, holds, deadlines, reply checking, reader payouts.
- Follow-up questions, coupons, bundles, subscriptions, gift readings.
- Letting the person switch currency. Other currencies.
- Collecting tax through Stripe Tax.
- Taking real money. Everything runs in the **Stripe sandbox** ("Midnight Poetry sandbox") until the real Terms, Privacy and refund wording are published (§10).

**Anti-goals: a failure even if it technically works**

- Someone pays and gets neither a reading nor a refund.
- Someone is charged twice, or a refund is made twice.
- The amount is decided by the browser.
- Card details touch Astro's servers.
- The AI uses meanings other than Astro's, names cards that weren't drawn, or gives medical, legal or money advice.
- One person's question or reading is visible to anyone else, including in logs.
- Any step goes over the free plan's 10 ms CPU limit, or the daily queue allowance.

## 3. Constraints

- **Workers Free:** 10 ms CPU per run (request, queue message or scheduled run). 50 outside fetches per run. Queues: 10,000 operations a day (about 3 per reading step), messages kept 24 hours. Cron triggers are free.
- Neon over HTTPS (`@astro/db/http`), as the rest of `astro-api`. The WebSocket client only where a multi-statement transaction needs to read back between statements.
- Setup and deploys in the browser only. Cloudflare runs deploys and migrations; GitHub only tests.
- Security is the top priority. Secrets only in Cloudflare.
- Dates shown as "01 Jan 2016".
- All wording goes in the copy catalogue so the owner can edit it in the portal.

## 4. Approaches considered

| | How | Trade-off | |
|---|---|---|---|
| **A. Queue, one step per run** | Payment confirmed → queue message. Each step (write, check, check, revise, finish/refund) runs alone and queues the next. State in Neon. | Each run is small, so it fits 10 ms. Retries built in. One source of truth in Neon. Some plumbing between steps. | **Chosen (owner, 29 Nov)** |
| B. Cloudflare Workflows | One workflow per reading, run and resumed by Cloudflare. | Least plumbing, but state lives in Cloudflare (kept 3 days on Free) as well as Neon, and it's harder to test like the rest of Astro. | |
| C. The progress screen drives it | The open page asks for each step. A scheduled check finishes abandoned ones. | Nothing new to set up, but slow when the page is closed and depends on the person's device. | |

Payment: Stripe's **hosted Checkout page** (product decision, 24 Nov), reached by a redirect. Embedded Checkout was not chosen: it would load Stripe's script on Astro's pages and widen the content security policy for no gain.

## 5. How it works

### 5.1 Ask and pay

1. **Ask screen** (mockup P4-Ask): question, "AI reading" (the real-reader option shows "Coming soon"), spread, and the price for the person's currency and spread. Guests see the existing sign-up prompt.
2. **Start checkout** (`POST /api/ask`). The server checks, in order, and stops with a clear message at the first failure:
   - signed in with a verified email;
   - the question is 1–280 characters after trimming, and passes the **question screen** (§5.5);
   - AI readings are on sale, and the AI setup can run a reading right now (`validateRoles` passes and `pickServices` finds three companies). If not, the Ask screen shows "AI readings are paused" instead of taking money;
   - the person is under the **daily limit** (portal setting, default 5 paid readings per person per day, counted in their time zone);
   - no unpaid checkout from the last 30 minutes is still open for this person. If one is, it is reused instead of creating another.
3. The server creates a `paid_reading` row (`awaiting_payment`), with the **currency from Cloudflare's country** for the request (`SG` → SGD, else USD) and the **amount from the price table**, both stored on the row. Then it creates a Stripe Checkout Session:
   - `mode: payment`, one line item using the **Stripe Price id** stored with the price row for that spread and currency (§5.9). The row also keeps the amount, which is copied onto the reading;
   - `client_reference_id` and `metadata.reading_id` = the row id; `customer_email` = the account email (Stripe needs it for the receipt);
   - `success_url` = `https://astroapp…/ask/{id}`, `cancel_url` = `https://astroapp…/ask?cancelled=1`;
   - `expires_at` = 30 minutes from now; Stripe idempotency key = `checkout-{id}`.
   The browser is sent to Stripe's page.
4. **Coming back** (`/ask/:id`): the page shows "Confirming your payment…" and asks the server every 2 seconds. Payment is confirmed by Stripe's webhook (§5.2). If the webhook hasn't arrived 10 seconds after the person is back, the server asks Stripe for the session once and applies the same "paid" step itself. A cancelled checkout returns to Ask with the question kept and the message "Payment cancelled. You haven't been charged."

### 5.2 Stripe webhook

`POST /api/stripe/webhook` on `astro-api`:

- Reads the raw body and checks the `Stripe-Signature` header (HMAC-SHA256 with Web Crypto, 5-minute tolerance, any of the listed `v1` signatures). Anything else gets a 400 and is ignored.
- Records each event id in `stripe_event`. An event already recorded is acknowledged and skipped, so Stripe's retries never act twice.
- `checkout.session.completed` with `payment_status = paid`: the "paid" step. In one batch, it checks the amount and currency on the session match the row, stores the payment intent id, marks the row `picking`, and creates the sealed deck(s) (§5.3). A mismatch refunds at once and alerts the owner.
- `checkout.session.expired`: the row becomes `expired` (nothing was charged).
- `charge.refunded` / `refund.updated`: confirms or fails a refund (§5.6).
- Every other event type is acknowledged and ignored.
- The handler does no AI work and stays well inside 10 ms.

### 5.3 Picking the cards

- The paid reading uses the existing draw machinery: a `draw_session` with a new `kind` column (`daily` or `paid`) and its `draw_deck` rows. The daily one-per-day rule (`draw_session_user_day_uq`) applies to `daily` only. The fan picker, fingerprint and verification page then work unchanged.
- The deck is shuffled and sealed when payment is confirmed, so the fingerprint shown before the pick was fixed before the person chose anything.
- When the last card is picked, the reading moves to `writing` and the first queue message is sent.
- If the person leaves before picking, the reading waits in the Journal and on Today as "Pick your cards". After 7 days unpicked, the remaining cards are picked at random and the reading runs (no refund needed, nothing was withheld). The person is told this on the pick screen.

### 5.4 The reading pipeline (queue)

**Queue:** `astro-readings`, consumed by `astro-api`. One message = `{ readingId, step, attempt }`. Batch size 1, so each run handles one step.

**Choosing services:** when writing starts, `pickServices` fixes one service per role from three different companies, stored on the reading (`services`). If a service fails, the step tries the next fallback for that role that is on, not cooling down and from a company not already used in this reading. The failing service gets the cooldown the AI settings already apply (timeout, server error, out of credit, rejected key). If a role runs out of usable services, the reading is refunded (`no_service`).

**Steps**

| Step | What it does | Next |
|---|---|---|
| `write` | The writer gets the question, the spread positions, each card and orientation, and **Astro's published meanings for exactly those cards**, plus the safety rules. It returns JSON: `{ paragraphs: string[], closing: string }`, or `{ declined: "unsafe_question" }`. | `check_1`, or refund (`declined`) |
| `check_1` | Checker 1 (another company) gets the cards drawn and the draft. It checks every card named was drawn, in the orientation drawn, and no others. Returns `{ pass: boolean, issues: string[] }`. | `check_2`, or `revise` |
| `check_2` | Checker 2 (a third company) gets the draft, the meanings given to the writer and the safety rules. It checks no meanings were invented and there's no medical, legal or money advice. Same JSON. | `ready`, or `revise` |
| `revise` | Once only. The writer gets its draft and all issues found, and returns a new draft. Both checks then run again. | `check_1` |
| a second failure | After the revision, any failed check refunds (`checks_failed`). | refund |

- Every step is **idempotent**: it updates the row only if the row is still at the step the message names (compare-and-set on `status` + `step` + `attempt`). A duplicate or late message changes nothing.
- AI replies are checked in code before use: valid JSON, the expected shape, total text within the length limit (about 4,000 characters for Three pairs). Anything else counts as a failed attempt of that step. Each step gets up to 3 attempts (across fallbacks) before the reading is refunded.
- Keys are decrypted per step with the existing `decryptKey` (Web Crypto, asynchronous). Calls go through the existing AI Gateway set-up and use the existing timeout per service.
- Results, check results (pass/issues per checker, without the issue text shown to the person) and which company did which role are stored on the reading.
- **CPU:** a step does one key decryption, one fetch and one small JSON parse. The existing `test:cpu` harness gets a case for each step and the webhook.
- **Never logged:** question, card meanings sent, drafts, issues. Logs carry the reading id, step, service id and outcome only.

### 5.5 Question screen and safety

- **Before payment**, a plain word list catches clear cases (self-harm, medical emergencies, legal action, gambling or investment decisions). The person sees support links instead of a checkout, with "We can't read on this question" and no charge. The list lives in code with tests. It deliberately catches only clear cases, to avoid turning away ordinary questions.
- **After payment**, the writer can decline (`unsafe_question`) and checker 2 checks safety. A declined question is refunded at once, and the refunded screen shows the same support links.
- AI services receive the question and the cards only. Never the person's name, email or account id.

### 5.6 Refunds

**Automatic refund** (full amount) when:

- the checks still fail after the revision (`checks_failed`);
- no usable AI service is left for a role (`no_service`);
- the writer declines the question (`unsafe_question`);
- a reading has made no progress for **15 minutes** (`stuck`, from the sweep in §5.7);
- the paid amount doesn't match the row (`amount_mismatch`).

**How:** the reading moves to `refunding` and the Stripe Refunds API is called on the payment intent, with idempotency key `refund-{id}`. The webhook confirms it, and the reading becomes `refunded`, with the reason stored. If the Stripe call fails, the sweep retries it. A refund is never issued twice: the idempotency key and the `refunding` status guard it.

**What the person sees:** a "You've been refunded" screen and email. It gives the reason in plain words ("The checks didn't pass, so we didn't show you a reading we couldn't stand behind"), says the question is saved, and has a button to ask again. Refunds take 5–10 days to show, depending on the bank, as Stripe states.

**Manual refund (portal):** **Orders and refunds** (owner and admin) lists paid readings by date, status, amount and currency. It never shows question or reading text. "Refund" asks for a reason and a fresh authenticator code, is audit-logged and emails the owner. A delivered reading can be refunded this way after "Report a problem" (§5.8).

### 5.7 The sweep (cron)

A scheduled handler on `astro-api`, every 5 minutes:

- `awaiting_payment` older than 1 hour → `expired`;
- a reading at the same step for more than 3 minutes → its step is sent to the queue again (the compare-and-set makes this safe);
- a reading with no progress for 15 minutes → refund (`stuck`);
- `refunding` older than 10 minutes → retry the Stripe refund;
- readings unpicked for 7 days → pick at random and start (§5.3).

Each run handles at most 20 readings, so it stays inside 10 ms CPU and 50 fetches. The rest are handled on the next run. Part 2b reuses this sweep for holds and deadlines.

### 5.8 Screens

Existing mockups are reused. New and changed screens are **mocked up on the canvas before the implementation plan** (owner's standing rule):

| Screen | Mockup |
|---|---|
| Ask (prices per spread, "AI readings paused", "daily limit reached", "can't read on this question", "payment cancelled") | update P4-Ask |
| Confirming payment | new |
| Pick your cards | existing fan (P4-PickFan) |
| Progress, including "Revising" and the leave-and-come-back state | update P4-AICheck |
| The reading, with "How this was checked", "Verify the shuffle", "Add a note", "Report a problem" | existing P4-AIReading |
| Refunded | new |
| Today and Journal: a paid reading waiting to be picked, writing, ready or refunded | small additions to S2-TodayMember and S2-Journal |
| Portal → Pricing: per spread and currency, sync status per row, "Save and sync to Stripe", on-sale switches, daily limit; real-reader section marked "Part 2b" | update Admin-Pricing |
| Portal → Orders and refunds: list, detail, manual refund | new |
| Emails: reading ready, refunded | new (text in the copy catalogue) |

"Report a problem" opens a short form (what went wrong, a few choices plus optional text) that appears on the order in the portal. The owner or admin decides on a manual refund.

### 5.9 Data

- **`paid_reading`:** id, user, kind (`ai`; `reader` reserved for 2b), spread, question, currency, amount (minor units), status, step, attempt, Stripe session id, payment intent id, draw session id, services used (role → service id + company), result (`paragraphs`, `closing`), check results, refund reason, problem report, timestamps (created, paid, picked, ready, refunded, last progress).
  - Statuses: `awaiting_payment`, `expired`, `picking`, `writing`, `ready`, `refunding`, `refunded`.
  - Deleting an account deletes its paid readings. Stripe keeps its own payment record, as the law requires.
- **`price`:** product (`ai_reading`, `reader_reading`), spread, currency, amount (minor units), Stripe Price id, sync status, updated by and at. No upper or lower bound of Astro's own (owner, 29 Nov). Only Stripe's limits apply: at least 0.50 in SGD or USD, at most 999,999.99, which the portal explains if an amount is outside them.
- **Syncing to Stripe** (owner, 29 Nov): each product and spread is a Stripe Product ("Astro AI reading · One card", and so on), created on first save. Stripe Prices can't be edited, so saving a new amount in the portal **creates a new Stripe Price** (idempotency key from the price row and the new amount), then stores its id and the amount together, then archives the old Stripe Price. If Stripe refuses or can't be reached, nothing changes in Astro: the old price keeps selling and the row shows "Not synced · Retry". Readings already paid keep the amount they paid. The Pricing screen shows each row as "Synced" or "Not synced".
- **Settings** (`app_setting`): `ai_reading_on_sale`, `reader_reading_on_sale` (stays off until 2b), `paid_daily_limit`.
- **`stripe_event`:** event id (primary key), type, received at. Kept 30 days.
- **Who changes prices:** the **owner only**, with a fresh authenticator code, audit-logged (my call: prices are money, like AI keys).
- **Roles:** the app's database login can read prices and create and update its own users' paid readings. It can't change prices or settings. The portal's login can read orders (without question and result text) and record manual refunds.

### 5.10 Security

- The amount and currency always come from the database, never from the browser. The webhook re-checks them against what Stripe charged.
- The webhook signature is checked over the raw body with a time tolerance. Events are deduplicated. Only the event types above are acted on.
- **Two restricted Stripe keys**, each with only what its Worker needs:
  - `astro-api`: Checkout Sessions write (which includes reading a session), Refunds write, Payment Intents read. Stored as a secret with the webhook signing secret.
  - `astro-admin`: Products write and Prices write, for syncing prices.
  Neither key is ever sent to the browser, and neither can do the other's job.
- Idempotency keys on every Stripe write. Compare-and-set on every state change.
- `/ask/:id` and its API answer only the reading's owner. The id is a random UUID, and no personal data goes in any URL.
- `POST /api/ask` is rate-limited and origin-checked like the other form endpoints, and needs a verified email.
- Card details stay on Stripe's page. Stripe.js is never loaded, so the content security policy is unchanged.
- No question, meanings, draft or reading text in logs, audit entries or portal lists.

## 6. Setup in the browser (summary; full steps go in DEPLOYMENT.md §22)

1. **Stripe sandbox:** create the two restricted keys (permissions in §5.10). Add a webhook endpoint `https://astroapp.midnightpoetry.studio/api/stripe/webhook` for `checkout.session.completed`, `checkout.session.expired`, `charge.refunded` and `refund.updated`, and copy its signing secret. Set the business name and statement descriptor ("ASTRO READING").
2. **Cloudflare:** Workers & Pages → Queues → create `astro-readings`. On `astro-api`, add the secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. On `astro-admin`, add `STRIPE_PRICES_KEY`. The queue binding and the 5-minute cron come with the code.
3. **Portal:** set the AI reading prices for SGD and USD (each shows "Synced" once Stripe has it) and turn AI readings on sale.
4. Test with Stripe's test cards: a normal payment, a declined card, and a forced check failure, which should refund. The force-failure switch works only while the Stripe key is a test key (`rk_test_`/`sk_test_`); with a live key the server ignores it.
5. **Going live** (later, separate step): only after the real Terms, Privacy and refund wording are published. Activate the Stripe account, create live keys and a live webhook, swap the three secrets, and save each price once so it syncs to the live account.

## 7. Testing

- **Unit:** the state machine (every step × pass/fail/duplicate/late message), service fallback across companies, reply validation, webhook signature (Stripe's documented test vectors), the question screen word list, currency from country, price bounds.
- **Database:** paid readings, prices and refunds against the Postgres stand-in, including role permissions (the app login can't change prices).
- **CPU:** each pipeline step and the webhook in `test:cpu`.
- **End to end:** the local stack with a fake Stripe (checkout redirect, webhook delivery, refunds) and the existing fake AI gateway, covering a happy path, a revision that passes, a revision that fails (refund) and a cancelled checkout.
- Nothing in tests calls the real Stripe or a real AI service.

## 8. Left to the builder

- Prompt wording (in code, with tests that the meanings and safety rules are included), exact JSON schemas, table and column names, retry counts within the limits above, and how the progress screen animates (following the animation rules already used).
- Page wording, written in the existing voice and added to the copy catalogue.

## 9. My calls for the owner to check

1. Prices are changed by the **owner only**, with an authenticator code.
2. A **daily limit** of 5 paid readings per person, changeable in the portal.
3. **Orders and refunds** is open to owner and admin. Manual refunds need an authenticator code and email the owner.
4. A paid reading left **unpicked for 7 days** is picked at random and delivered, rather than refunded.
5. A question caught by the pre-payment screen gets support links and **no charge**. One caught after payment is **refunded**.
6. ~~Amounts between 1.00 and 500.00~~ → no bounds of Astro's own; only Stripe's limits (owner, 29 Nov).
7. ~~Line items built from Astro's price table~~ → prices sync to Stripe from the portal (owner, 29 Nov).

## 10. Before real money

- The real Terms, Privacy and a refund policy published (portal → Text → Legal).
- The Stripe account activated with business details (owner, in Stripe).
- A live webhook and live restricted keys swapped into `astro-api` and `astro-admin`, and each price saved once to sync it.
