# Zi Wei Dou Shu (紫微斗数): a chart service beside tarot and oracle

Status: approved by the owner (9 Dec 2026, 15:37: "Ok build it"). Stage 0 is PR #115. Mockups: canvas "Zi Wei Dou Shu (9 Dec)", boards Z1–Z8, in the Orbit look: https://claude.ai/artifact/2ppJoMKFdUNNNnUhzVpPEk. Plan in the Astro project: `claude/zi-wei-dou-shu-plan.md`.

## 1. Intent

The owner wants a reading service for people who don't want tarot or oracle cards. Zi Wei Dou Shu (Purple Star Astrology) is widely known in Singapore, Malaysia, Taiwan and Hong Kong. It reads one fixed chart calculated from the moment of birth: twelve palaces (life areas), fourteen main stars and their helpers, four transformations (化禄 Abundance, 化权 Power, 化科 Recognition, 化忌 Friction), and timing layers (ten-year period, year, lunar month, day).

Reference: Dougles Chan's guide (https://dougleschan.com/zi-wei-dou-shu/), used for **structure only** (stars, palaces, transformations, auxiliaries, timing, a four-pass reading, the ethics of reading). No text from it is copied. Every meaning in Astro is Claude's original writing, edited by the owner, in English and 中文.

## 2. Owner decisions (9 Dec)

- **Free:** the full 12-palace chart, for signed-in accounts only. A **free monthly reading** (流月) for everyone, guests included.
- **Paid:** the **daily insight** (流日), sold as a **14-day pass or a 30-day pass** (one payment, no renewal). Since 9 Dec 14:48 this is the one **Daily pass** that also unlocks Numbers (see the Numbers plan); a pass holder without a chart sees "Build your chart to use it here". The Zi Wei and Numbers profiles stay separate. AI readings and real-reader readings of the **ten-year period** (大限), **the year** (流年) or **a question**.
- **Its own Chart tab.** Tabs become Today · Chart · Ask · Journal · Account; Patterns moves inside Journal.
- **"Calculate as: male / female (traditional method)"**: required, editable, never shown on the chart or share images.
- **AI and real readers from day one.** The reader list is filtered to readers **approved for Zi Wei** by the owner or an admin.
- **Monthly and daily readings come from owner-edited text, not AI.** AI writes only the paid readings.
- **Readers see** the chart, the question, and the birth date, time and **place**. They **never see the name**.
- **Chart rules:** see §4.
- **Astro's own English names** for stars and palaces; **safety rules** in §11; **no chart without a birth hour**.

## 3. Goals, non-goals, anti-goals

Goals
- A person enters their birth details once and gets a correct chart, the same chart every time, on any device.
- A guest gets a useful monthly reading without signing up and without sending their birth details anywhere.
- Paid readings use the same checkout, queue, checks, refunds and reader flow as tarot readings.

Non-goals
- Charts for other people (partners, children, clients): no consent from the person charted. Readers who want that use their own software.
- Compatibility (合盘) readings, Feng Shui, BaZi, Qi Men Dun Jia.
- Hourly timing, or months and days beyond the current ones (except the 5-day strip on the daily pass).
- Traditional Chinese.

Anti-goals
- A chart that changes after it was saved, because of a rule change, an engine update or a time-zone mistake.
- Fear-selling: no lifespan, death, illness, disaster or "bad year" language anywhere, written by us, the AI or a reader.
- Birth details reaching an AI service, a log line, an analytics count or a share image.

## 4. Chart rules (fixed, owner decision 9 Dec)

Schools differ on four points. Astro uses one setting for each and says so in the app (Account → Chart → "How Astro calculates"):

| Rule | Astro's choice | iztro setting |
| --- | --- | --- |
| When the year changes | Lunar New Year (正月初一) | `yearDivide: 'normal'`, `horoscopeDivide: 'normal'` |
| Births 23:00–24:00 | The next day's 子 hour (month and day both move) | cast as 00:00–01:00 of the next day (Stage 0 found iztro's `dayDivide: 'forward'` keeps the old lunar month when the next day starts a new one) |
| Born in a leap month | Days 1–15 count as the month it repeats; day 16 onward counts as the next month | `fixLeap: true` |
| Clock time or sun time | Sun time, from the birth city | (Astro, before iztro) |

- **Sun time:** the clock time is converted with the birth city's IANA time zone **as it was on that date** (Singapore was UTC+7:30 until 31 Dec 1981; Malaysia and others changed too; some places had summer time), then to local mean time by longitude, then by the equation of time for that date. The two-hour period (时辰) comes from the result. Example: 16 Aug 1992, 14:30 in Singapore → 13:21 sun time → 未 hour.
- **"Two-hour period" input** (no exact time): the person picks the period directly; no correction.
- **Locking:** the rules are site settings. They can be changed only by the owner with step-up 2FA, and only while no chart has ever been saved. After that the portal shows them read-only.
- **Engine version:** each saved chart records the engine version. An iztro upgrade must pass the golden tests (§14) unchanged; a release that changes any golden chart is not taken.

## 5. Screens

### 5.1 Chart tab (Z1, Z2, Z4)
- **First visit (Z1):** date of birth (solar or lunar; lunar shows a "leap month" tick when that year has one), time (exact, or two-hour period), "I don't know my birth time", city (searchable list, §7.3), Calculate as, the privacy note, **Build my chart**. The sun-time line updates as the person types ("Corrected to solar time for Singapore: 13:21, the 未 Wei hour").
- **Unknown hour:** no chart. A short note explains why (the hour decides the Life palace) and points to tarot and oracle readings.
- **Your chart (Z2, accounts):** the classic 4×4 square, palaces in their fixed branch positions, the centre showing Life and Body palaces, the five-element bureau, year stem-branch and hour. Each palace shows its name (English or 中文 by app language, the other small), main stars with brightness, auxiliary stars that carry a transformation, the stem-branch, and a marker for the current **Decade**, **Year** and **Month**. Empty palaces say "Empty · borrows …" (the opposite palace's main stars). The Life palace has a gold edge; the selected palace a blue one (blue for actions, gold for the "card").
- **Palace detail:** tap a palace for its stars in words, brightness, transformations and its meaning from the Zi Wei library; plus the timing line when a marker sits there. Buttons: **This month · free** and **Get a reading**. Footer: "A chart shows tendencies and timing, not a fixed fate. Astro never reads lifespan, illness or other people's charts."
- **Chart labels:** an EN / 中文 switch on the chart only (some people read the chart in Chinese and the app in English).
- **Desktop (Z4):** chart on the left (600 px), palace detail and a "Now" list on the right: Decade, Year, Lunar month, Today, each with its four transformations and a link.
- **Editing birth details:** Account → Chart. The first save, and any change within 24 hours of it, is free. After that, one change per 30 days (stops people charting friends). Paid readings keep the chart they were bought with.

### 5.2 Monthly reading (Z3), free for everyone
- Shows the lunar month's palace (with its dates, e.g. "Lunar month 11 (冬月 · 庚子) · 09 Dec 2026 – 07 Jan 2027"), the palace card, and three short parts: **Focus** (the palace and its stars), **Help** (where the month's 化禄 lands) and **Watch** (where the month's 化忌 lands).
- **Guests:** they fill in the Z1 form; the chart and the reading are worked out on the phone, from text the app already has. Nothing is sent, nothing is saved. The page says so. Below: "See all twelve palaces" (sign-up) and a link to the daily pass.
- **Accounts:** the reading is saved to the Journal once per lunar month (chip 紫微).

### 5.3 Daily insight (Z5), paid pass
- Without a pass: today's palace name and date only, then the offer: **14 days** or **30 days**, "One payment. It doesn't renew, and your free monthly reading stays free.", **Continue to payment**.
- With a pass: **Lean on** (the day's palace), **Help** (the day's 化禄), **Go easy** (the day's 化忌), a 5-day strip, and "30-day pass · 23 days left". Days are the person's own local days, in their time zone.
- Buying while a pass runs extends it. A pass is for the account, and needs a saved chart.
- Saved to the Journal only when the person taps "Save to Journal" (otherwise the Journal would fill with 30 near-identical entries).

### 5.4 Ask (Z6)
- **What should it read?** Decade · This year · A question (280 characters, as today).
- **Who reads it?** AI reading · A real reader. Readers: **Any Zi Wei reader** (the open queue, approved Zi Wei readers only) or a named approved reader, with their languages.
- What each side sees, in one line under the choice (AI: chart and question only; reader: chart, question, birth date, time and place, never the name).
- Price for the choice in the person's currency; **Continue to payment**. Without a saved chart, Ask sends the person to Z1 first.

### 5.5 Reader Desk (Z7)
- Request title: a request number (**ZW-** + 4 characters from the reading id, not a count), the reading type, the due time and the person's language. No name.
- A compact chart, and "Birth details for your own checks": date (solar and lunar), clock time, city, sun time and hour, Calculate as, with **Copy details**. They leave the Desk when the request closes (delivery plus the follow-up window, or refund).
- Reply, follow-up, AI check, deadlines, earnings: the existing reader flow. Zi Wei requests get their own deadline setting (default 72 hours, since a chart reading takes longer than three cards).
- Profile: **"Reads Zi Wei Dou Shu"**: the reader asks; it shows "Waiting for approval" until the owner or an admin approves.

### 5.6 Portal (Z8)
- **Zi Wei library** (owner edits; admins and moderators read): tabs Palaces · Stars · Star in palace · Transformations · Monthly and daily lines · Words and labels; English / 中文; drafts, preview in the app, publish, history, "Find a line", as in Card library.
- **Site settings → Zi Wei Dou Shu:** the on/off switch (starts off; can't be turned on until every library entry is published in both languages), the four chart rules (§4), the reader deadline.
- **Pricing (owner):** Daily pass 14 days, Daily pass 30 days, AI decade, AI year, AI question, Reader decade, Reader year, Reader question; SGD and USD; synced to Stripe like the other prices; a daily limit setting as for tarot.
- **Readers:** a "Zi Wei" column with Approve / Remove (owner or admin, audit-logged). Removing it doesn't take away requests already claimed.

## 6. Engine

- New `packages/ziwei`: the only code that imports **iztro 2.5.8** (MIT; depends on dayjs, i18next, lunar-lite, lunar-typescript). Pinned exactly; Dependabot updates need the golden tests (§14).
- Input: solar or lunar date, leap flag, two-hour index (0–12, after the sun-time step), Calculate as. Output: Astro's own `ZiweiChart` (plain JSON, about 3 KB): 12 palaces (branch, stem, palace key, main stars with brightness, auxiliary stars, natal transformations, decade age range), Life and Body palace, bureau, year stem-branch, hour, engine version. Star and palace names are **keys** (`zi_wei`, `life`…), never iztro's English names; Astro's words come from the library.
- Timing: `timing(chart, date, timeZone)` returns the decade, year, lunar month and day palaces with their four transformations.
- **Where it runs:** in the browser only, in a lazy chunk loaded by the Chart tab and the guest monthly page. Measured on 9 Dec in Node: ~24 ms per chart and ~15 ms per timing call after warm-up, ~72 ms for the first call; far over Workers Free's 10 ms CPU. So no Worker ever calculates a chart. Stage 0 measures the bundle size and the API-side validation in workerd.
- **The server trusts structure, not content:** when the browser saves a chart, the API checks it against a strict schema (exactly 12 palaces, one of each branch, only known keys and enums, ranges in order, size cap) and recomputes nothing. A person who sends a forged chart only changes their own readings; nobody else's data is affected.

## 7. Data and privacy

### 7.1 Tables (one migration, the next free number at build time; 0027 if the guidance card's 0026 merges first)
- `ziwei_profile`: `user_id` (PK, cascade), `birth` (ciphertext: date, calendar, leap flag, clock time or two-hour index, city id), `chart` (ciphertext: the `ZiweiChart`), `key_version`, `engine_version`, `calc_as` (inside the ciphertext, not a column), `saved_at`, `changed_at`, `change_count`.
- `paid_reading`: new `service` (`tarot` default, `ziwei`), `ziwei_scope` (`decade`, `year`, `question`), `ziwei_chart` (ciphertext snapshot of the chart at purchase). `spread` becomes nullable, with a check: tarot needs a spread; Zi Wei needs a scope and no spread. All existing rows stay tarot.
- `daily_pass`: `id`, `user_id`, `days` (14 or 30), `starts_on`, `ends_on` (local dates), `paid_reading`-style Stripe fields (session, payment intent, mode, currency, amount, refund).
- `price`: `product` gains `ziwei_ai`, `ziwei_reader`, `ziwei_pass`; the `spread` column's check widens to the variants `decade`, `year`, `question`, `d14`, `d30` for those products.
- `reader_profile`: `reads_ziwei` (requested), `ziwei_approved_at`, `ziwei_approved_by`.
- `app_setting`: `ziwei_enabled`, `ziwei_rules`, `ziwei_reader_deadline_hours`.
- Zi Wei library: `ziwei_text` override and version tables shaped like the card meaning ones, keyed by entry key and locale.

### 7.2 Encryption
- AES-GCM with a new secret `ZIWEI_DATA_KEY` (separate from `AI_KEY_ENCRYPTION_KEY`), a random 12-byte IV per write, and the user id as associated data (a ciphertext copied to another row won't decrypt). `key_version` allows rotation.
- Decrypted only: for the person themselves, for the reader of an open request, and in the queue step that builds an AI prompt (the chart only). Staff can't open it in the portal.
- Never logged; error reports drop request bodies on Zi Wei routes. Plan 5 totals count charts saved, monthly readings and passes, never birth details.
- **Download my data** includes the birth details and chart in plain JSON. **Delete my chart** (Account → Privacy) removes `ziwei_profile`; paid readings keep their snapshot until the account is deleted (they are payment records), and the privacy page says so.

### 7.3 Cities
- A built-in list of about 400 cities (every capital, plus the larger cities of Singapore's neighbours, China, Taiwan, Hong Kong, Australia, the UK and the US) with longitude and IANA time zone, from GeoNames (CC BY 4.0, credited on the licences page). Search in English and Chinese. "Not listed? Pick the nearest city."
- The list ships with the Chart chunk; no geocoding service is called.

## 8. API (astro-api)

- `GET /api/ziwei/me`: the decrypted profile and chart (account), or 404.
- `PUT /api/ziwei/me`: save or change birth details and chart; enforces the 24-hour / 30-day rule; Turnstile not needed (signed in, rate-limited per account).
- `DELETE /api/ziwei/me`.
- `POST /api/ziwei/month`: save this month's reading to the Journal (keys only; the text is rendered from the library).
- `GET /api/ziwei/day?keys=…`: the day's published lines for the given palace and transformation keys, only with an active pass.
- `POST /api/ziwei/pass/checkout`, `POST /api/ziwei/reading/checkout`: the existing checkout code with Zi Wei products.
- Reader routes: the existing Desk routes, plus the birth details for an open Zi Wei request.
- Guests use none of these; their monthly reading needs only the published library text, served with the app's other copy.

## 9. AI readings

- The writer gets: the chart (as keys, with Astro's names for them in the reading's language), the timing layer asked for, the person's question as quoted data, the reading's language, and Astro's library lines for the palaces involved. Never a name, email, birth date, time or city.
- Structure: what the palace and its stars say; the transformations; the timing; one or two practical suggestions; a closing line. Same length limits as tarot readings.
- Checkers (two other companies, as today) use a Zi Wei rubric: the palaces, stars and transformations named exist in the chart and are used correctly; the safety rules (§11) hold; no fatalism; it answers the question. A failed reading gets one revision, then a refund, as today.
- "Challenge this reading" is not offered on Zi Wei readings at launch.

## 10. Readers

- Approval: the reader turns on "Reads Zi Wei Dou Shu" in Desk → Profile; the owner or an admin approves in Portal → Readers. Only approved readers who are taking requests appear in Ask.
- "Any Zi Wei reader" requests go to the open queue, shown only to approved Zi Wei readers. A named reader who doesn't take it in time: the request falls back to that queue, as today.
- AI screening of replies, the contact-details check, follow-ups, earnings (60% share) and manual payouts: unchanged.
- The reader guidelines get a Zi Wei section (the safety rules, no copying of other people's interpretations, using the birth details only for the request).

## 11. Safety rules (writers, checkers, readers and the library)

- No lifespan, death, illness or diagnosis. The Health palace is read only for rest, pace and habits.
- No pregnancy, fertility or baby's-sex predictions; no "when will I marry" as a date.
- No reading of other people's charts; questions about another person are read from the asker's own palaces.
- No fatalism: tendencies and timing, never "will happen". Friction (化忌) is described as where effort goes, never as bad luck.
- Unsafe questions: the existing safety stop (support links, no charge).

## 12. Content (Claude drafts, the owner reviews in batches)

12 palace intros · 14 main stars and 12 auxiliaries (six helpful, six difficult) · 168 star-in-palace meanings, each with a "when dim" line · 48 transformation-in-palace lines · monthly lines (Focus, Help, Watch) and daily lines (Lean on, Help, Go easy) per palace and transformation · empty-palace lines · chart-rule and privacy notes · Astro's English and Chinese names for every star, palace, brightness and transformation. About 25–30k words in English, the same again in Chinese. Batches of about 40 entries, each reviewed in the portal before the next.

## 13. Today, Journal, sharing

- **Today:** a small "Your month: Career" line links to the Chart tab when the person has a chart. Tarot stays the main Today draw.
- **Journal:** Zi Wei entries (month, saved days, paid readings) with a 紫微 chip, and an Entries / Patterns switch at the top (Patterns moves here). Patterns doesn't count Zi Wei entries at first.
- **Sharing:** not at launch. Later: an image of the monthly reading (palace and text, never birth details or the chart grid).

## 14. Tests

- **Golden charts:** 30+ birth moments checked by hand against two other calculators, including: late 子 hour; leap months (2020 leap 4th month, 2023 leap 2nd month); births between Li Chun and Lunar New Year; Singapore before and after 1 Jan 1982; a summer-time birth (London, New York); each of the 12 Life palace branches; each of the five bureaux.
- Sun-time unit tests (time zone history, longitude, equation of time) against published values.
- Schema tests for `ZiweiChart`: forged charts (13 palaces, unknown keys, oversized) are refused.
- Encryption: round trip, wrong user id fails, key rotation.
- Browser tests: guest monthly reading sends no request containing birth details (checked on the network log); chart save, edit limits; pass purchase in Stripe test mode; Ask with an approved reader; Desk details disappear after closing.

## 15. Build order and dependencies

- **Depends on** the admin portal rebuild for Workers Free (PR #108 and its stages): the Zi Wei library is built in the new portal, not the old one.
- **Stage 0:** `packages/ziwei`, sun time, golden tests, bundle size, API validation CPU in workerd. Stop if the chunk is over 200 KB gzipped (then trim iztro's languages).
- **Part A:** the library (content batches) and the portal pages; switch stays off.
- **Part B:** Chart tab, birth details, guest monthly reading, Journal and Patterns move. Migration here.
- **Part C:** daily pass and AI readings, Pricing rows.
- **Part D:** reader approvals, Desk, reader readings, guidelines section.
- **Later:** landing page chapter (EN and /zh/), monthly share image.

## 16. Claude's calls (the owner can change any)

1. Birth details: free to change within 24 hours of the first save, then once per 30 days.
2. Daily pass: buying again extends it; days follow the person's time zone; days aren't saved to the Journal unless the person taps Save.
3. Zi Wei reader deadline: 72 hours by default (tarot stays 48).
4. Request numbers: ZW- and 4 characters derived from the reading id.
5. "Challenge this reading": not on Zi Wei readings at launch.
6. Chart labels have their own EN / 中文 switch.
7. Guests' monthly reading needs no Turnstile, because nothing is posted.
8. City list from GeoNames (CC BY 4.0), about 400 cities, credited.
