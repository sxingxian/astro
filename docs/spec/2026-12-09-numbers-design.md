# Numbers: numerology and feng shui numbers, free and with the Daily pass

Status: approved by the owner (9 Dec 2026, 23:18: "build"). Stage 0 (this engine) is `packages/numbers`. Mockups: canvas "Numbers (9 Dec)", boards N1–N9, in the Orbit look: https://claude.ai/artifact/2sKhYS6sNeuNSbvmEhL2Gd. Plan in the Astro project: `claude/numbers-plan.md`.

## 1. Intent

The owner asked for "top 5 premium numbers for TOTO and 4D behind a paywall, plus free personal numbers", worked out with numerology and feng shui.

Every 4D number and every TOTO combination has exactly the same chance in every draw. Nothing here changes that, and Astro never says or implies otherwise. The owner agreed (9 Dec): the product sells **depth, personalisation and meaning**, not odds. "Top 5" means the five numbers that **best match the person's profile today** (resonance), never the five most likely to win.

Why: the Consumer Protection (Fair Trading) Act makes misleading claims an unfair practice; the Gambling Control Act 2022 prohibits advertising unlawful gambling and aims to minimise gambling harm; app stores reject apps that encourage gambling; and a product that promises winnings turns every losing draw into a refund request. **A lawyer reviews the Numbers wording before launch** (added to the legal review list).

## 2. Owner decisions (9 Dec)

1. **The honest frame above.**
2. **Free = the number of the day only** (accounts). Everything else needs a pass.
3. **One Daily pass** (14 or 30 days, one payment, no renewal) covers Numbers **and** the Zi Wei daily insight. It is the Zi Wei spec's `daily_pass`; whichever ships first creates it.
4. **Numbers keeps its own profile**, not shared with Zi Wei.
5. **Numbers for the date**: a list worked out from the date alone, the same for everyone; **no game names or draw days** (a list for every date), **Daily pass only**, **inside the app only**.
6. **Each 1–49 set = 6 main numbers + 1 extra number shown apart** (the owner's "system 7"). Called "6 + extra from 1–49", never "System 7".
7. **Numbers is separate from the tarot reading**: its own tab; Today is tarot only; today's card plays no part in the scoring. Claude's follow-through, shown on the mockups: tabs become **Today · Chart · Numbers · Ask · Journal**, and **Account moves to a round button at the top right** of every screen (phones keep 5 tabs; readers still get Desk as a 6th).

## 3. Goals, non-goals, anti-goals

Goals
- The same person on the same day always sees the same numbers, on any device, and can see every reason behind each one.
- Nobody can work out another person's numbers.
- Fits Workers Free: one person's day costs a few ms of CPU, once a day.

Non-goals
- Odds, predictions, "hot" or "due" numbers, past results, draw schedules.
- AI. Explanations are owner-edited lines.
- Numbers for other people.

Anti-goals
- Any wording, screen, email, push message or share image that names a game, a draw, a jackpot or a result, or suggests better chances.
- Numbers changing in the middle of someone's day (a weights change applies from their next local midnight).

## 4. What the person gets

| | Free (accounts) | Daily pass |
|---|---|---|
| Today | **Number of the day** (1–49) and its one-line meaning | **Top 5 4-digit** and **top 5 sets of 6 + extra from 1–49**, ranked by resonance |
| Core numbers | — | Life Path, Kua and element, lucky digits |
| Why | One line | Every layer and every point behind each pick, plus near misses |
| Ahead | — | The number of the day for the next 7 days |
| Date list | — | Numbers for the date, today + 6 days |
| History | — | Past 90 days in Journal (Numbers chip) |
| Guests | Sign-up prompt (a birth date is needed) | — |

## 5. The algorithm (`@astro/numbers`, ALGO_VERSION "v1")

Integer maths, deterministic, explainable, no dependencies. Every result stores its version.

### 5.1 Inputs
- Profile (once): date of birth; Calculate as (male / female, traditional method; used only for Kua); optional Expression number from the name at birth (`expressionNumber()`, run on the phone; only the number is sent and stored); Cantonese sounds on/off.
- Daily: the person's local date. Supported years 1900–2100.

### 5.2 Core numbers
- **Life Path**: all birth-date digits summed and reduced; 11, 22, 33 kept as master numbers and scored by their root (11 → 2).
- **Personal Year** = birth month + birth day + current year, reduced; **Personal Month** = PY + month; **Personal Day** = PM + day.
- **Lo Shu missing**: digits 1–9 absent from the birth date.
- **Kua**: from the lunar birth year (changes at Lunar New Year; table for 1900–2101 generated from lunar-typescript, `pnpm --filter @astro/numbers build-lny`). Before 2000: male 10 − s, female 5 + s; from 2000: male 9 − s, female 6 + s (s = the year's last two digits, reduced). Kua 5 → 2 (male) / 8 (female). Elements: 1 Water, 2/5/8 Earth, 3/4 Wood, 6/7 Metal, 9 Fire. He Tu digits: Water 1 6 · Fire 2 7 · Wood 3 8 · Metal 4 9 · Earth 5 0.
- **Day stem** = (Julian day number + 9) mod 10 → 甲乙丙丁戊己庚辛壬癸; **day branch** = (JDN + 1) mod 12 → 子…亥. Both checked against lunar-typescript every week from 1900 to 2100 in the tests.

### 5.3 Digit points (owner-editable; defaults)
| Layer | Points |
|---|---|
| Life Path root | +3 |
| Personal Day | +3 |
| Expression root (if given) | +2 |
| Personal Year, Personal Month, birth-day root | +1 each |
| Kua element's digits | +2 |
| Digits of the element that feeds it | +2 |
| Digits of the element it feeds | −1 |
| Day stem's element feeds / controls the Kua element | +1 / −1 |
| Lo Shu missing digits | +1 |
| Cantonese sounds (if on) 8 / 9 / 6 / 4 | +2 / +1 / +1 / −3 |

When the elements and sounds disagree (digit 4 for a Water Kua), sounds win by default and the breakdown says so; the person can switch sounds off.

### 5.4 Picks
- **4-digit**: all 10,000 scored (digit points; +2 when the digits reduce to the Life Path root; +2 when they reduce to the Personal Day; −4 for four of a kind) plus seeded jitter (0–0.75). The best ~300 are kept without sorting all 10,000, then 5 are taken that have at most two of any digit, aren't a reshuffle of an earlier pick, and differ from every earlier pick in at least two places. Resonance = score ÷ the #1 pick's score.
- **Sets of 6 + extra**: each 1–49 number scores 2 × its root's points + its units digit's + ½ × its tens digit's; +2 for the birth day, +1 for the birth month, +1 if its root is the Life Path root; plus jitter (0–1.5). Five sets of 6 by seeded weighted draw (weight e^(4 × normalised score)); a set is kept only with at least 2 numbers above 31 (so it isn't all birth dates; no effect on odds), at least 3 tens groups, and at most 2 numbers shared with any earlier set. Each set's **extra** is the best-scoring number outside it that isn't already another set's extra; it doesn't count towards resonance.
- **Number of the day**: the best 1–49 number whose digits reduce to the Personal Day (no jitter; ties to the smaller number). The week ahead repeats this for the next 7 days.
- **Lucky digits**: the 4 highest-scoring digits.

### 5.5 Seed
HMAC-SHA256(`NUMBERS_SEED_KEY`, `userId|birth|calculateAs|day|v1`, dates as y-m-d without leading zeros) → xoshiro128**. Web Crypto, so the same on Workers, browsers and Node. Same person, day and key → same numbers. A different key, or a different person with the same birth date, gets different jitter. The number of the day has no jitter.

### 5.6 Numbers for the date (same for everyone)
- Inputs: **Universal Day** (all digits of the date, reduced), Universal Month, Universal Year, day of the month; **weekday planet** (Chaldean: Sun 1, Mon Moon 2, Tue Mars 9, Wed Mercury 5, Thu Jupiter 3, Fri Venus 6, Sat Saturn 8); the day pillar's stem and branch elements (branches: 子亥 Water, 寅卯 Wood, 巳午 Fire, 申酉 Metal, 丑辰未戌 Earth).
- Points: Universal Day +3; planet +2; Universal Month, Universal Year, day of the month +1 each; stem element +2; branch element +1; element feeding the stem +1; sounds as above (owner setting).
- Same picks as §5.4 with the planet in place of the Life Path, the Universal Day in place of the Personal Day, and the date's day and month for the 1–49 bonuses. Seed: HMAC(key, `date|y-m-d|v1`).
- Worked once per date for everyone and stored.

### 5.7 Worked examples (golden tests, test key "test-secret")
Born 14 May 1990, male, on Wed 09 Dec 2026: Life Path 11, PY 2, PM 5, PD 5, Kua 1 Water, 丁 Fire day, Lo Shu missing 2 3 6 7 8. Digit points 0:0 1:2 2:5 3:0 4:−1 5:5 6:4 7:1 8:2 9:3; lucky digits 2 5 6 9; number of the day **5**; week 6 16 26 9 19 2 12.
- 4-digit: **5252** (100) · 5226 (87) · 2556 (87) · 5582 (87) · 6122 (83).
- Sets: **2 5 25 29 32 47 + 15** (100) · 2 14 15 26 45 47 + 29 (90) · 2 16 18 32 35 45 + 5 (83) · 15 24 32 40 41 42 + 2 (78) · 9 20 32 34 40 45 + 11 (65).

| Date | Universal Day · planet · pillar | Number | 4-digit top 5 | Set #1 |
|---|---|---|---|---|
| Wed 09 Dec 2026 | 4 · Mercury · 丁巳 | 22 | 8789 7897 2875 5882 4288 | 2 16 32 38 42 44 + 47 |
| Thu 10 Dec | 5 · Jupiter · 戊午 | 5 | 0255 5135 5151 3558 2552 | 1 5 23 33 41 45 + 32 |
| Fri 11 Dec | 6 · Venus · 己未 | 6 | 7566 2616 3606 5856 6560 | 6 23 28 33 42 46 + 15 |
| Sat 12 Dec | 7 · Saturn · 庚申 | 7 | 9889 8891 8799 8098 8909 | 8 9 26 37 39 44 + 17 |
| Sun 13 Dec | 8 · Sun · 辛酉 | 8 | 1988 9889 1819 8983 8081 | 18 19 31 36 44 45 + 8 |
| Mon 14 Dec | 9 · Moon · 壬戌 | 9 | 1919 1899 9659 6996 6199 | 1 9 15 28 32 36 + 18 |
| Tue 15 Dec | 1 · Mars · 癸亥 | 19 | 6116 1196 1981 9191 2161 | 10 13 18 19 37 46 + 1 |

## 6. Stage 0 results (9 Dec)

- `packages/numbers`: engine, Lunar New Year table, 32 tests: golden examples above; rules on 1,500 personal days (60 birth dates × 25 days, both ways, with and without Expression and sounds) and every day of 2027; seeding (determinism, other key, other person, same date list for everyone); input checks; calendar against lunar-typescript.
- **CPU in workerd** (the CPU budget script, `--entry test/fixtures/spin-worker.ts`, a new person each call): one person's full day (both top 5s, sets, week ahead) median **2.9 ms**, p90 3.5, first call 6.1 ms; one date's list median **2.3 ms**. Under Workers Free's 10 ms, so it runs in the data Worker on the first request of the day and the result is stored. CI keeps this as a test (`works out Numbers within the live 10 ms budget`).

## 7. Screens (mockups N1–N9)
- **N1 Today**: tarot only; the new tab bar and Account button.
- **N2 Numbers tab, free**: number of the day; a locked list of what the pass adds; the Daily pass (14/30 days, also the Zi Wei daily insight); "a pass doesn't make any number more likely".
- **N3 Numbers tab, pass**: 4-digit / 6 + extra switch, top 5 with resonance bars, week ahead, link to the date list.
- **N4 Why a number**: points per digit and layer, whole-number bonus, feng shui today, near misses.
- **N5 Set up**: birth date (Numbers only), Calculate as, optional name (worked out on the phone), sounds switch, an "I understand" tick, privacy note.
- **N6 About these numbers**: how they're made, what they can't do, same-day rule, National Problem Gambling Helpline 1800-6-668-668 and ncpg.org.sg webchat.
- **N7 Desktop**: Numbers in the side menu; both lists side by side with the breakdown and week.
- **N8 Portal → Numbers**: switch (starts off), points per layer (draft, publish, history, preview with a test profile), formats, fixed safeguards (read-only).
- **N9 Numbers for the date**: 7-day strip, Universal Day, planet, day pillar, number of the date, switch, top 5; "Everyone sees the same numbers".

## 8. Guardrails (fixed, not settings)
1. Every Numbers screen carries: "For reflection and entertainment. These numbers don't change the outcome of any lottery or draw." (wording editable in Portal → Text; showing it can't be turned off).
2. No game names, logos, draw days, jackpots, results, "you would have won", countdowns or draw reminders; no links to betting sites.
3. No share image, email or push message carrying numbers. Inside the app only; never on the landing page or in search.
4. The About sheet with the helpline.
5. Accounts are 18+. The feature switch starts off. A person can turn Numbers off; their profile and saved numbers are deleted.
6. No AI.

## 9. Engineering (Parts A and B)
- **API (astro-api)**: `GET /api/numbers/today` (free payload only: number of the day and its line; never the lists or core numbers); `GET /api/numbers/today/full` (checks an active Daily pass on the server every call; 402 without); `GET /api/numbers/history` (pass, 90 days); `GET /api/numbers/date/:yyyy-mm-dd` (pass; today to +6 only). The first call of the person's local day computes and stores; later calls read. Rate limit 30/min per person. `NUMBERS_SEED_KEY` must be at least 32 random characters.
- **Data (one migration)**: `numbers_profile` (date of birth, Calculate as, Expression, sounds; AES-GCM under `NUMBERS_DATA_KEY`; in Download my data; deleted with the account, from Account → Privacy, or when Numbers is turned off) · `number_day` (user, local date, algo version, result JSON) · `numbers_date` (date, algo version, result JSON; no user) · `numbers_weights` (versioned, personal and date sets; owner only, step-up 2FA, audit-logged; applies from the next local midnight) · `daily_pass` (shared with Zi Wei) · settings `numbers_enabled` (off), formats, sounds default.
- **Portal**: Numbers page; Text → Numbers lines (EN + 中文); Pricing → Daily pass rows. Built in the rebuilt portal (PR #108 stages).

## 10. Build order
1. **Stage 0 (this)**: `packages/numbers`, golden and rules tests, CPU check in workerd.
2. **Part A**: tab bar (Numbers tab, Account button), profile and set-up, free view, About sheet, wording (EN + 中文), switch off. Built: the free view works out only the number of the day on each request (`personalFreeNumbers`, ~1.5 ms in workerd) and stores nothing but the sealed details; `number_day` and history come with Part B.
3. **Part B**: Daily pass (shared with Zi Wei), pass endpoints and screens, breakdown, week, date list, history.
4. Portal page when the rebuilt portal lands. Landing never.

## 11. Open
- Refund rule for the Daily pass: settled with Zi Wei (Claude suggests refundable within 7 days if unused).
- The new tab bar also changes the Zi Wei Chart tab's screens; Part A updates them together.

## Part B1 (10 Dec): the Daily pass, top 5 lists and reasons

- `daily_pass` (migration 0032): one row per checkout; `starts_on` / `ends_on` (local dates) are set only when Stripe says it's paid. A pass bought while one runs starts the day after the latest one ends.
- Pricing: product `daily_pass`, options `d14` and `d30` (the `price.spread` column now holds a reading's spread or a pass length; `SPREADS_OF` says which product takes which). Test mode: staff only.
- API: `GET /pass` (active pass and prices; `?back=1` asks Stripe directly after checkout), `POST /pass/checkout {days}` (confirmed email needed; reuses an open checkout for 30 minutes; metadata `pass_id` only), `GET /numbers/today/full` (402 without an active pass; no-store). All need the Numbers switch and both keys.
- Webhook: `checkout.session.completed` → paid (a wrong amount, currency or mode is refunded at once and opens nothing); `checkout.session.expired` → expired; `charge.refunded` with `refunded: true` → the pass ends. A partial refund leaves it running.
- Refunds: no self-serve refund (owner decision pending; lawyer to review the terms). The owner refunds in Stripe.
- Web: free view with the pass offer (N2); with a pass, the top 5 in both formats, core numbers and the week ahead (N3), and Why this number (N4).
- Download my data: a `passes` part (paid, refunding or refunded passes; no Stripe ids).
- Next, B2: numbers for the date (N9), 90-day history, desktop side-by-side (N7), Portal Numbers weights (N8), passes in Portal → Orders.

## Part B2 (10 Dec): numbers for the date, history, desktop

- `GET /numbers/date/:yyyy-mm-dd`: pass only; today to 6 days ahead in the person's time zone (400 otherwise, impossible dates included). Worked out per request (~2.3 ms), so no `numbers_date` table.
- `number_day` (migration 0038): user, local date, algo version, the day's whole result sealed with `NUMBERS_DATA_KEY` (extra data `number_day:<uid>:<date>`), portal role refused. Written the first time a pass holder opens a day (first write wins), read back after; kept 90 days (trimmed on each write). Saving changed details deletes today's row; turning Numbers off deletes all; Download my data's `numbers` part carries `days`.
- `GET /numbers/history`: pass only; the kept days, newest first: date, number of the day, Personal Day, #1 four-digit, #1 set.
- Web: `/numbers/date` (N9), `/numbers/history`, a Numbers chip in Journal's filter row, and the desktop layout (N7: both lists, the reasons in a third column).
- Next, B3: Portal → Numbers (points per layer, draft/publish, preview; a version starts at each person's next local midnight) and passes in Portal → Orders.

## Part B3 (10 Dec): Portal → Numbers and passes in Orders

- `numbers_weights` (migration 0039): version, personal points, date points (jsonb), created/published by and at. `published_at` empty = the draft (one at most, unique index). A trigger refuses any change to a published version's points or dates, and its deletion (clearing who made it on account deletion is allowed). The portal role may read and write it.
- Points: `@astro/numbers` `readPersonalPoints` / `readDatePoints` (whole numbers −5 to 5 for every layer and the sounds of 8, 9, 6, 4; unknown or missing keys refused); the tie-break nudge stays fixed. Read back through the same check in the app.
- Which version a day uses: `weightsFor(db, today, tz)` picks the latest version whose publish moment's local date (in the person's time zone) is before `today`; none → built-in defaults (`w0`). Used by the free number of the day, the full view and the numbers for the date. Kept days are tagged `v1.w<n>`.
- Portal: permission `numbers.edit` (owner only). `POST /admin/api/numbers` with `save` / `discard` / `copy` (no code) and `publish` (authenticator code). Audit actions `numbers.draft`, `numbers.publish` (with each changed point), `numbers.discard`. Preview worked out in the browser with a preview key.
- Orders: the 25 newest paid passes (email filter shared), with Open in Stripe. The portal role can read only the listed `daily_pass` columns (not the Stripe session or refund ids).

## Free pick (10 Dec, owner)

- The free view (`GET /numbers/today`) also returns `freePick`: the **#5** four-digit number and the **#5** set (6 main + extra), named "Your free pick today" with the generic format labels. No resonance, reasons or other picks.
- It works out the whole day once (`personalNumbers` with the day's points version) and keeps it in `number_day` for everyone who opens Numbers, not only pass holders; history shows those days to pass holders. The privacy notice's Numbers line now mentions the kept days.

## Feels right / Not for me (16 Dec, owner)

The owner asked about feeding past draw results into the lists. Declined: draws are independent, so past results carry no information about future ones, and selling picks as improved by them would be a misleading claim (§1). The honest alternative, agreed: personal feedback.

- **Marks:** `POST /numbers/mark { format: "four" | "sets", rank: 1–5, vote: 1 | -1 | 0 }`. Ranks 1–4 need an active pass; #5 (the free pick) needs only details. The day must already be kept (`number_day` with today's points version), so only picks the person was shown can be marked; 409 `no_day` otherwise. One mark per pick per day; vote 0 removes it.
- **Storage:** `numbers_taste` (migration 0042): one row per person, the marks sealed with `NUMBERS_DATA_KEY`, AAD `numbers_taste:<uid>`, each mark `[date, format, rank, vote, digit mask]`; trimmed to 90 days on each write; portal role revoked. `DELETE /numbers/taste` clears it; `DELETE /numbers/me` and account deletion too; `PUT /numbers/me` drops today's marks. Export: `marks` in the `numbers` part.
- **Effect:** `tasteFor(marks, today)`: net votes per digit over the 90 days **before** today. The engine adds `clamp(net, ±taste)` per digit as reason `taste`, where `taste` is a personal points layer (0–5, default 3; `readPersonalPoints` gives versions without it the default). No marks or all-zero → identical results to before. The seed is unchanged.
- **Payloads:** `/numbers/today` → `freePick.marks: { fourDigit, set }` (−1/0/1); `/numbers/today/full` → `marks: { four: { rank: vote }, sets: {...} }` for today; `/numbers/me` → `taste: boolean`. Telegram's pages don't get marks and show no buttons.
- **Wording:** "Noted. Your lists lean this way from tomorrow. This shapes which numbers feel like yours; it doesn't change any draw." Never results, hits, "lucky" or "did it win?".

## Pattern numbers, the daily record and learning (20 Dec, owner)

The owner asked to add four 4D digit methods (+5 mirror, 9-complement, triangle hearts, 12-digit triangle). As commonly used they start from past draw results; in Astro they start from the person's own dates instead (past results stay out, see "Feels right / Not for me").

- **Engine** (`patterns.ts`, rebuilt 22 Dec to match the owner's methods sheet; the sheet's own example 6172 / 4876 / 6371 is a golden test): three starting numbers, the birth DDMM, the birth YYYY and today's DDMM (the sheet's 1st, 2nd and 3rd prizes). `startNumbers(v)` → `mirror` ((d + 5) mod 10), `complement` (9 − d), `triangleHeart` (fold the 4 digits to 1; middle of row 2, both of row 3, the tip) and the triangle's `rows`. `patternsFrom(a, b, c)` adds `triangle12` (a + b + c folded to 4) and, at the top level, the four numbers that get a bonus: `triangle12`, and today's `mirror`, `complement`, `triangleHeart`. `personalNumbers` adds a whole-number bonus to those four before the tie-break nudge: `max(0, points[method] + clamp(learn[method], ±patternLearn))`, the larger when two methods give the same number. Picks carry `pattern` (the points) only; the method and workings are never in the result. The date list doesn't use patterns.
- **Points:** personal layers `patternTriangle12`, `patternMirror`, `patternComplement`, `patternTriangleHeart`, `patternLearn` (0–5, default 2). `readPersonalPoints` reads the names used before 22 Dec (`patternHeart` → `patternTriangle12`, `patternOpposite` → `patternComplement`) and gives older versions the defaults for every later layer.
- **Learning** (in the sealed `numbers_taste` row): marks carry which methods gave the pick (bit i = `PATTERN_METHODS[i]`: triangle12, mirror, complement, triangleHeart; bits 0–2 kept their places when the methods were renamed, and saved names `heart`/`opposite` are read as `triangle12`/`complement`). Only a pick with a pattern bonus counts; each method keeps `[value, date]`, a value that halves every 180 days. A changed vote adds the difference; changed details take back that day's marks' learning. `learnedFor(today)` rounds each faded value to whole points.
- **Record** (`numbers_record`, migration 0044): per person per local date, sealed with AAD `numbers_record:<uid>:<date>`: `{ triangle12, mirror, complement, triangleHeart, top: { method: rank }, marks: { method: vote } }` (records from before 22 Dec hold `{ birth, heart, mirror, opposite, … }`). Written once when the day is first worked out, updated on marks of pattern picks, trimmed to 730 days, in the `numbers` export part as `records`. Portal role revoked.
- **Weekly counts** (`numbers_method_week`, methods renamed by migration 0052): `(week_start Monday, method) → shown, yes, no`, bumped when a day is first worked out (a method's number in the top 5) and when marks change. Portal role: select only.
- **Portal:** pattern workings in Preview (computed in the browser for the test profile), the last 4 weeks' counts with suggested points (±1 when marks lean ≥ 0.3 either way, at least 30 showings and 20 marks), "Copy suggestions to the draft".
- **App:** the whole-number part of a pick's reasons adds "One of today's pattern numbers · +N" (`app.numbers.why_pattern`, EN + 中文). Nothing else changes.
