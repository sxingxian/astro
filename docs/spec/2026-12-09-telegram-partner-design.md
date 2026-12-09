# Telegram readings through Metadosi (partner API)

Owner decision, 9 Dec 2026: Metadosi's Telegram bots are the front end for Astro tarot; Astro stays the only place that shuffles, reveals, holds meanings and (later) writes AI insights. Full plan: the Claude Doc "Astro tarot in Metadosi's Telegram bots: plan" (https://claude.ai/artifact/K9qdRQ9Vm5b6MRLNERcZ9o). Tarot is off by default and is switched on only for the bot the owner picks, so it isn't a service for every bot.

## Step 1 (this change): free readings
- **Link:** Metadosi's Worker binds to astro-api's `TarotPartner` entrypoint (`services: [{ binding: "ASTRO", service: "astro-api", entrypoint: "TarotPartner" }]`); both are on the same Cloudflare account. One RPC method, `call(envelope)`.
- **Envelope:** `{ method, args, ts, nonce, sig }`; `sig` = hex HMAC-SHA256 with `PARTNER_METADOSI_KEY` over `` `${ts}.${nonce}.${method}.${JSON.stringify(args)}` ``. Refused when older or newer than 60 s. Every method is safe to repeat, so a replay inside the window changes nothing.
- **Methods:** `status`, `startDraw { person, spread, timeZone, deck }`, `pick { person, sessionId, stage, positions }`, `getReading { person, sessionId }` (cards with Astro's published meanings and the reveal once complete), `forgetPerson { person }`. `person` is a UUID the partner keeps per person and bot; Astro stores `metadosi:<uuid>`.
- **Rules:** a partner person is a member without an account: one free reading per spread per local day (the bot's time zone), both spreads, the deck the bot chose (Astro or Astro Marseille). Readings are deleted after 30 days (by `start_partner_draw`, no cron). Never sent before the reading is complete: deck orders, orientations, salts.
- **Switches:** `telegram_partner_on` (Portal → Settings, off by default, a fresh code to turn on). Maintenance mode refuses everything but `status` and `forgetPerson`. `PARTNER_CALLS` rate limit: 600 calls a minute.

## Later steps
- Card images: Astro's own art pre-rendered to PNG for Telegram (Metadosi sends text only until then).
- Paid AI insight with Telegram Stars: payment source `telegram_stars`, refunds go back through Metadosi (`refundStarPayment`), Astro tells Metadosi through a binding to Metadosi's `AstroEvents` entrypoint.
