# AI reads your own-deck draw: the choice on the Log a draw form (7 Dec 2026)

Why: the owner asked where the option is for the AI to read a draw logged from your own deck. Plan 5 Part 1 said a
person logs a draw and "either logs the meaning themselves or asks AI to read it", but the build only offered the AI
reading later, on the saved draw (`/own/:id`), and only once an AI price exists, so nobody could find it.

Mockups: the canvas page "AI reads your log (7 Dec)" (AI1–AI6). Owner approved them on 7 Dec ("ok build").

Owner decisions (7 Dec): paid, the same price as any AI reading (no free AI readings); the question is optional, and a
blank one gets a general reading of the spread; the choice sits on the Log a draw form.

## 1. Log a draw (`/own/new`), AI1, AI2, AI6

- A new section after the cards, "Who reads it?", two radio choices:
  - **Read it myself** (default), marked "Free"; the form saves as today ("Save to my Journal").
  - **AI reading · {price}**, with one line, "Checked by two other AIs.": the price for the chosen spread in the person's currency, from the same options
    as the saved draw's AI box (`askOptions(…, "own")`, new `GET /api/own/options`).
- With AI chosen, the question gets the hint "Leave blank for a general reading.", and the button reads
  "Save and pay {price}". Pressing it saves the draw (`POST /api/own`, unchanged), then starts the checkout of that
  draw (`POST /api/own/:id/checkout`, unchanged apart from §2) and goes to Stripe.
- If the checkout is refused after the draw is saved (unsafe question, sold out for the day, paused, or anything else),
  the person lands on that draw's Ask page (`/own/:id/ask?why=…`), which already shows each of those states and keeps
  the question. The draw is never lost and never logged twice.
- Leaving Stripe without paying now returns to the draw (`/own/:id`, or `/season/:id` for a seasonal spread), where the
  AI box is still offered, instead of the Ask tab.

### States of the AI choice, AI3

| When | The AI choice |
| --- | --- |
| No price for the person's currency, not on sale, paused (checks, safety stop, spending cap), or test mode for non-staff | shown, disabled, "Coming soon" |
| 10 own-deck AI readings today (Pricing setting) | shown, disabled, "Back tomorrow" with the limit |
| Email not confirmed | can be chosen; Save and pay saves the draw, then the draw's Ask page shows the existing "Confirm your email first" line |
| Options still loading or failed to load | disabled, no price |

Staff in test mode can buy, as everywhere else.

## 2. The question is optional for AI readings of own-deck and seasonal draws, AI4

- `POST /api/own/:id/checkout` and `POST /api/season/:id/checkout` accept an empty question (still at most 280
  characters, still screened when there is one). Paid questions on the Ask tab still need one.
- The writer, the reviser and "Challenge this reading" get "No question was asked: give a general reading of the spread
  as a whole" instead of "Question: …". The checkers never saw the question, so they don't change.
- `paid_reading.question` stays `not null`; a general reading stores `""`. Migration 0025 relaxes its check from 1–280
  to at most 280 characters (the Ask tab's API still requires one).
- Wherever a paid reading's question is shown (the reading, Today, the Journal, the saved draw's list of AI readings,
  share images), an empty one reads "General reading" (`app.paid.general`), without quotation marks. Share images
  leave the question line out.
- The Journal row of an own-deck or seasonal draw with an AI reading says "AI reading" (AI5); the count was already
  in the Journal data.
- The saved draw's Ask page (`/own/:id/ask`, `/season/:id/ask`) marks the question optional with the same hint, and the
  box on the saved draw no longer says "a reading of your question".

## 3. Not changed

- Price, the 10-a-day limit, the writer and two checkers, automatic refunds, the queue and Challenge: as built.
- The AI box on a saved draw stays, for older draws and for a second reading.
- Daily draws and seasonal spreads have no "Who reads it?" on their draw screens (seasonal spreads keep their Ask page).
- No new Cloudflare services, settings, tables or emails; one small migration (0025, a check constraint).

## 4. Wording (Portal → Text, English and 中文)

Reused from Ask: `app.ask.who_label` (Who reads it?) and `app.ask.soon` (Coming soon), with Ask's card-style choice.
New: `app.own.who_self`, `app.own.who_self_body`, `app.own.who_ai`,
`app.own.who_ai_body`, `app.own.who_limit`, `app.own.question_hint`,
`app.own.save_pay`, `app.own.pay_note`, `app.paid.general`. Changed default: `app.own.ask_body` (no longer assumes a
question).

## 5. Shorter wording (owner, 7 Dec, after the merge: "this is so wordy")

Each choice is now a title and its price: "Read it myself · Free" and "AI reading · {price}", with one line under AI
("Checked by two other AIs."). Not on sale or at the limit, the AI card shows only "Coming soon" or "Back tomorrow".
The question hint is "Leave blank for a general reading." and the note under the button "Your draw is saved first,
even if you don't pay." `app.own.who_soon_body` was removed.
