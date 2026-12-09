# Paid AI insight for Telegram readings (Metadosi), 10 Dec 2026

Step 3 of [the Telegram partner](2026-12-09-telegram-partner-design.md). A person who finished a free reading in a Metadosi bot can buy Astro's AI reading of it, paid in Telegram Stars on Metadosi's side.

## 1. Flow

1. Metadosi calls `quoteInsight(person, sessionId, question)` before sending a Stars invoice. Astro checks: the reading is this person's and complete, no other live insight on it, fewer than 10 in 24 hours, the question isn't a crisis (`screenQuestion`), and AI is ready (`aiReady`: services, safety stop, spending cap).
2. Once Telegram reports the payment, Metadosi calls `orderInsight(person, sessionId, question, charge, stars)`. It is idempotent on `charge` (Telegram's `telegram_payment_charge_id`, unique in `paid_reading.partner_charge`). The same checks run again; a refusal means nothing started and Metadosi refunds at once.
3. The order is a `paid_reading` with no `user_id`, `partner_subject = metadosi:<uuid>`, `currency = 'xtr'`, `amount_minor` = Stars, `held = false`, `status = writing`, and its `draw_session_id` set to the free reading. The existing pipeline runs unchanged.
4. On `ready`, or on a refund (`refunding` becomes `refunded` at once, as there's nothing for Astro to refund), Astro calls Metadosi's `AstroEvents.call({ method: "insightDone", args: { orderId } })` over the `METADOSI` service binding, signed like the partner's calls. `partner_told_at` records that it heard; the sweep retries untold orders after a minute, five a run.
5. Metadosi then calls `insightStatus(person, orderId)` and gets `{ status, stars, charge, insight, refundReason }`. It sends the insight, or refunds the Stars with `refundStarPayment` and says why.

## 2. Data

Migration 0031 (expand only): `paid_reading.user_id` drops NOT NULL; adds `partner_subject`, `partner_charge` (unique), `partner_told_at`; checks: exactly one of `user_id`/`partner_subject`; a partner row is `kind = 'ai'`, `currency = 'xtr'`, not held, with a charge; `xtr` only on partner rows.

App code that reads a person's readings filters by `user_id`, so partner rows never appear there. The pipeline and refund step use a left join for the person (no email for partner rows). Admin Orders shows them as "Telegram (Metadosi)".

## 3. Privacy

Astro gets only the random person id, the question and the Stars amount. Forget (`forgetPerson`) deletes the free readings and blanks the question, draft and checks of finished orders, keeping the payment record.
