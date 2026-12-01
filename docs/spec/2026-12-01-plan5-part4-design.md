# Plan 5 Part 4: Simplified Chinese and seasonal spreads

Status: approved by the owner (1 Dec 2026), including the calls in §9 and the "Find a line" search added the same day. Mockups: canvas page "Plan 5 · Chinese and seasons (1 Dec)", boards C1–C5 and S1–S4.

## 1. Intent

Plan 5's goals (owner, 30 Nov) include "Simplified Chinese with seasonal spreads". Astro's first audience is Singapore, where many people read Chinese first, and where festivals such as Lunar New Year and Mid-Autumn are natural moments to draw cards. Part 4 lets people use Astro in Simplified Chinese and gives signed-in accounts a free spread at four moments in the year.

## 2. Owner decisions (1 Dec)

- **Chinese covers everything except the legal pages:** app, landing page, emails, the 78 card meanings, AI readings and challenges. Terms, Privacy and Reader guidelines stay English, with a Chinese note, until the lawyer approves a Chinese version. The portal stays English.
- **Claude drafts all the Chinese; the owner reviews** it in Portal → Text and Card library, which get an English / 中文 switch.
- **Seasonal spreads:** Lunar New Year, Mid-Autumn, New Year's Eve, and each person's birthday.
- **Free once per season** for signed-in accounts, saved in the Journal. An AI reading of it is paid like any other.

## 3. Goals, non-goals, anti-goals

Goals
- A person who reads Chinese can use the whole app, read their cards and get an AI reading without meeting English, except the legal pages.
- The owner can correct any Chinese wording in the portal, with the same drafts, preview, publish and history as English.
- Four seasonal spreads, verifiable like the daily draw (sealed deck, fingerprint), each once per season.

Non-goals
- Traditional Chinese, other languages, or a Chinese portal.
- Chinese legal pages (waiting for the lawyer).
- Machine translation at run time: every Chinese word is written ahead of time and editable.
- Seasonal spreads for guests, or reader readings of a seasonal spread (readers already draw for their clients).

Anti-goals
- A half-translated screen: an English word on a Chinese screen (other than names, the legal pages and "Astro") is a bug.
- Spreads that can be drawn twice in a season by changing a setting (birthday, time zone, language).
- Slower pages: no Chinese web font download; Chinese uses the phone's own fonts.

## 4. Approaches (my calls; the owner handed over the how)

**Language storage.**
- (A) Chinese defaults in code next to the English ones, and a `locale` column on the portal's text tables so overrides and published versions are per language. *Chosen*: it extends the system the owner already uses, keeps every key's length limit and placeholders checked, and a missing Chinese text fails the build.
- (B) Chinese only as portal overrides, no defaults in code: the owner would paste ~1,000 texts, and nothing checks completeness.
- (C) A separate Chinese site: two deployments to keep in step.

**Choosing the language.** A person's language is saved on their account (`en` or `zh`) and follows them across devices; guests use a cookie. The first visit picks from the browser's language (any `zh*` → 中文). Switches: Account → Language, and a small "English / 中文" link at the foot of Today, sign-in and sign-up. The landing page is static, so it has two copies: `/` (English) and `/zh/` (中文), each linking to the other and naming the other with `hreflang`.

**Seasonal spreads.**
- (A) New spreads in the existing sealed-deck engine (one full 78-card deck, N cards picked), kind `seasonal`, with a season key such as `lny-2027`. *Chosen*: verifiable like every free draw, reuses the picker, Journal, Patterns, Share and Delete.
- (B) Reuse "Three pairs" with renamed positions: can't do four cards, and would use up the day's free three-pair reading.

**Build order.** Two pull requests: 4a Chinese, then 4b seasonal spreads (with their wording in both languages). Both before Lunar New Year's Eve, 5 Feb 2027.

## 5. How it works

### 5.1 Chinese (4a)

- **Wording:** every app, landing and email key gets a Chinese default in `packages/copy/src/zh/`. A test fails if a key has no Chinese, if its placeholders differ, or if it's over its length limit. Legal keys stay English.
- **Card names and meanings:** standard Chinese card names (愚者, 魔术师, 圣杯王牌…) and all 78 meanings in `packages/meanings/src/zh/`, same shape and same tests as English.
- **Database (migration 0017):** `user.locale` (`en`/`zh`, default from the browser at sign-up); `locale` on `text_override`, `text_version` and `text_preview` (existing rows become `en`); readers' `reader_profile.languages` (which languages they read in, shown on their Ask card as "Reads in: English · 中文").
- **App:** the copy endpoint returns the person's language; dates read "2026年12月1日" in Chinese (`formatDate`/`formatMonth` take a language). `<html lang>` follows the language. Chinese text uses the phone's own fonts (PingFang SC, Noto Sans/Serif SC, Microsoft YaHei), with no download.
- **Legal pages in Chinese mode:** shown in English under a note: "以下条款以英文版本为准。中文版本将在律师审阅后提供。"
- **Emails:** sent in the person's language.
- **AI readings and challenges:** the writer gets Astro's Chinese meanings and is told to write in Simplified Chinese; both checkers are told the language. The question can be in either language.
- **Share images:** Chinese labels; the image is drawn with the phone's Chinese fonts.
- **Reviews:** the contact filter also refuses WeChat, QQ and similar IDs (微信, vx, 加我…) and full-width digits and ＠.
- **Portal:** Text and Card library get an **English / 中文** switch; drafts, preview, publish and history are per language. Publishing Chinese landing text rebuilds `/zh/` as English does today.
- **Finding a line (owner, 1 Dec):** Portal → Text gets a **Find a line** box. The owner pastes a wrong phrase seen in the app, or types English words or a line's key. It matches the shown language's text, the English beside it and the key (NFKC-normalised, case-insensitive), across Landing, App and Emails, and lists each match with the matched words highlighted and the tab it lives on; editing, preview and publish work from the results as usual. It works in English mode too. Card library gets the same search over card names and meanings in both languages.
- **Workers Free for the portal:** the search runs in the browser over lines the page already has; there is no server search. When the current tab has no match, the browser fetches the other tabs one at a time (each the same request as opening that tab), so no request is bigger than today's. The App tab carries about 150 KB of English defaults and roughly doubles with Chinese beside it; a workerd CPU check covers the portal Text App tab with both languages, and if it comes near 10 ms the tab loads one group at a time.
- **Landing:** `/zh/` is a full Chinese copy, built from the same wording keys.

### 5.2 Seasonal spreads (4b)

| Season | When it's open (person's local days) | Cards and positions |
|---|---|---|
| Lunar New Year (农历新年) | Lunar New Year's Eve to the Lantern Festival (2027: 5–20 Feb) | 4: Spring · Summer · Autumn · Winter (the year ahead, season by season) |
| Mid-Autumn (中秋) | 7 days before the festival to the day after (2027: 8–16 Sep) | 3: What has come to fullness · What to let go of · Who to gather close |
| New Year's Eve (跨年) | 26 Dec to 7 Jan | 3: The year behind · What to carry forward · The year ahead |
| Birthday (生日) | The person's birthday and the 6 days after | 3: The year you're leaving · Your gift this year · Your lesson this year |

- **Dates:** Lunar New Year and Mid-Autumn dates are a table in code (checked: 2027 6 Feb / 15 Sep, 2028 26 Jan / 3 Oct, 2029 13 Feb / 22 Sep; the build adds years to 2035 after checking each). The portal can switch each season on or off (Site settings → Seasonal spreads).
- **Once per season:** a season key (`lny-2027`, `mid-autumn-2027`, `new-year-2028`, `birthday-2027`) is unique per account, so changing time zone or birthday can't reopen it. The birthday is month and day only (no year), set in Account, changeable once every 300 days.
- **Drawing:** the normal fan picker on one sealed 78-card deck, with the fingerprint shown first and Verify afterwards. Each card shows its Astro meaning plus a line for its position, written per season. Saved in Journal and Patterns, shareable, deletable (deleting doesn't reopen the season). No 7-day check-ins.
- **Today:** while a season is open and not yet drawn, a card above the daily draw: "Lunar New Year spread · open until 20 Feb". After drawing, it links to the reading until the season closes.
- **AI reading of a seasonal spread:** "Ask AI about this spread" on the finished reading, at the Three pairs price, as many as paid for (the same rule as own-deck AI readings). The writer gets the season and each card's position.
- **Guests:** see the Today card with "Sign up free to draw it".

### 5.3 Portal

- Text and Card library: English / 中文 switch and the Find a line search (C5).
- Site settings: **Seasonal spreads** on/off for each of the four seasons, with the next open dates shown (S4). Owner and admin (`settings.edit`).
- Users: shows each person's language.

## 6. Setup in the browser

4a: nothing before merge; after merge, the owner reviews the Chinese in Portal → Text and Card library (it's live as drafted; corrections publish as usual). 4b: nothing before merge; each season is on by default and can be turned off in Site settings.

## 7. Testing

- Every key and card meaning has Chinese; placeholders and limits match.
- A Chinese-mode crawl of every app screen at 360 and 1280: no English words outside an allow-list (names, "Astro", card fingerprints), and the layout rules pass.
- AI prompts carry the language and the Chinese meanings; emails go in the person's language.
- Find a line: matches Chinese, English and keys across tabs, highlights the match; browser-only.
- CPU (workerd): the copy endpoint in Chinese, and the portal Text App tab with both languages, stay under 10 ms.
- Seasons: open and close on the right local days (including around midnight and across time zones), once per season whatever the settings change, birthday change limit, verifiable decks.

## 8. Left to the builder

The Chinese wording itself (drafted for review); the exact position lines per season; icons for the seasonal cards.

## 9. My calls for the owner to check

- Legal pages stay English in Chinese mode, under a Chinese note.
- The AI reading of a seasonal spread costs the Three pairs price, including the four-card Lunar New Year spread.
- Birthday is month and day only, changeable once every 300 days.
- No reader readings of seasonal spreads.
- Chinese uses the phone's fonts rather than a downloaded Chinese font, to keep pages fast.
