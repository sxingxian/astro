# Deploying Astro

Every step below is done on a website, in your browser: **Cloudflare**, **GitHub**, **Neon** and **Resend** now, and **Stripe** and the AI providers later. You never need a terminal, Command Prompt or PowerShell. Cloudflare runs every build, deploy and database migration for you. Allow about an hour the first time.

| Address | Serves | Cloudflare Worker | Status |
| --- | --- | --- | --- |
| `astro.midnightpoetry.studio` | Landing page (and `/zh/` in Chinese, §27) | `astro-landing` | **Built (plan 1)** |
| `astroapp.midnightpoetry.studio` | The app: daily draw, readings, journal, accounts; Ask (coming soon), Terms, Privacy, reader guidelines, Desk and My log for readers | `astro-api` (since Stage 2; `astro-app` is retired, §20) | **Built (plan 2; plan 4 · part 1)** |
| `astro.midnightpoetry.studio/admin` | Admin portal: text and legal pages, card meanings, team and readers, users, settings, AI services, audit log | `astro-admin` | **Built (plan 3; plan 4 · part 1)** |

**Plan 4 · Part 1** (fan picker, reversed cards, desktop layout, legal pages, readers and their private log) needs no new Worker, setting or secret. It ships with the next `astro-app` and `astro-admin` deploys; the checks are in step 15.

Sections marked *(plan N)* are for parts that aren't built yet. They're here so the whole setup is planned in one place.

## Before you start

**Accounts:** Cloudflare (with `midnightpoetry.studio`), GitHub (owner of `sxingxian/astro`), Neon, Resend, and an account at each AI company you'll use (step 12).

**A password manager with a password generator** (Bitwarden, 1Password, Apple Passwords or similar). You'll create several secret values. For each one:

- Generate it in the password manager: **at least 40 characters, letters and numbers only** (hyphens are fine; no other symbols, because they break database addresses).
- Save it there with a clear name (for example "Astro · Neon migrator password").
- Paste it only into the website field this guide names. Never put it in an email, a chat, a GitHub file or a screenshot.

**Where each value ends up:**

| Value | Made in | Goes into |
| --- | --- | --- |
| `migrator` database password and address | Neon (step 4) | Cloudflare → `astro-api` → build secret `DATABASE_URL_MIGRATOR` (before Stage 2: `astro-app`) |
| `astro_web` database password and address | Neon (step 4) | Cloudflare → Hyperdrive `astro-web` (step 5) |
| Hyperdrive ID (not secret) | Cloudflare (step 5) | GitHub file `apps/app/wrangler.jsonc` (step 8) |
| Turnstile site key (not secret) | Cloudflare (step 6) | GitHub file `apps/app/wrangler.jsonc` (step 8) |
| Turnstile secret key | Cloudflare (step 6) | `astro-api` secret `TURNSTILE_SECRET_KEY` |
| Resend API key | Resend (step 7) | `astro-api` secret `RESEND_API_KEY` |
| Sign-in secret (see step 9 for what it does) | Your password manager (64 characters) | `astro-api` **and** `astro-admin` secret `BETTER_AUTH_SECRET` (the same value in both) |
| `astro_admin` database password and address | Neon (step 4, item 6) | Cloudflare → Hyperdrive `astro-admin` (step 5) |
| Admin Hyperdrive ID (not secret) | Cloudflare (step 5) | GitHub file `apps/admin/wrangler.jsonc` (step 8) |
| AI key encryption key | Your password manager (64 characters, **numbers only**) | `astro-admin` secret `AI_KEY_ENCRYPTION_KEY` (step 14) |
| AI company API keys | Each AI company's website (step 12) | Admin portal → **AI settings**. Never a Cloudflare secret. |
| Landing Deploy Hook URL | Cloudflare → `astro-landing` (step 14e) | `astro-admin` secret `LANDING_DEPLOY_HOOK_URL`. Nowhere else. |

The values that aren't secret (the Hyperdrive IDs and the Turnstile site key) can instead be sent to Claude, who will put them into the code for you.

## How a release goes out

```
pull request on GitHub ──► GitHub runs the tests ("verify"); a pull request can't merge until they pass
merge to main          ──► Cloudflare builds each Worker whose files changed
                           tests → build → deploy
                           astro-api also updates the database first; if that fails, nothing is deployed
```

If any step fails, that Worker isn't deployed and the previous version keeps serving.

## 1. Cloudflare: domain and security settings

At **dash.cloudflare.com**:

1. **Add a domain** → `midnightpoetry.studio`, then change the nameservers at your domain registrar to the two Cloudflare shows. Each Worker creates its own address and certificate on its first deploy, so the domain must be in the same Cloudflare account.
2. Open the domain → **SSL/TLS → Overview** → **Full (strict)**. Then **SSL/TLS → Edge Certificates** → **Always Use HTTPS** on, **Minimum TLS Version** 1.2.
3. **Security → Bots** → **Bot Fight Mode** on.
4. If `astro.midnightpoetry.studio` was ever attached to a Pages project or another Worker, remove it there first.

## 2. GitHub: protect `main`

Cloudflare deploys every change that lands on `main`, so `main` must only accept tested pull requests.

At **github.com/sxingxian/astro** → **Settings → Rules → Rulesets → New ruleset → New branch ruleset**:

- **Ruleset name:** `Protect main`. **Enforcement status:** Active. **Bypass list:** leave empty.
- **Target branches:** **Add target → Include default branch**.
- Tick:
  - **Restrict deletions** and **Block force pushes** (already ticked).
  - **Require a pull request before merging**, with **Required approvals: 0** (GitHub doesn't let you approve your own pull request).
  - **Require status checks to pass** → **Add checks** → type `verify` and pick it. Also tick **Require branches to be up to date before merging**.
- **Create**.

Check: open any file on `main` and click the pencil. GitHub should only offer to save your change on a new branch with a pull request, not straight onto `main`.

## 3. Cloudflare: landing page Worker `astro-landing`

At **dash.cloudflare.com** → **Workers & Pages → Create → Import a repository** → connect GitHub if asked → pick `sxingxian/astro`.

- **Project name:** `astro-landing` (it must be exactly this).
- **Build command:** `pnpm install --frozen-lockfile && pnpm cf:build:landing`
- **Deploy command:** `pnpm cf:deploy:landing`. Replace the suggested `npx wrangler deploy`, which fails on this project.
- **Root directory:** `/`

After it's created, open the Worker → **Settings → Build** and check:

- **Git branch (production):** `main`
- **Non-production branch builds:** off
- **Build variables:** add `NODE_VERSION` = `22`
- **Build watch paths → Include:** `apps/landing/*`, `packages/cards/*`, `packages/copy/*`, `packages/tokens/*`, `packages/ui/*`, `packages/config/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `turbo.json`
- **Build watch paths → Exclude:** `*.md`, `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*/test/*`, `*/e2e/*`
- **Build cache:** on

The first build starts by itself. If it ran before you finished the settings, open **Deployments** and press **Retry build**. The address `astro.midnightpoetry.studio` is created on that first deploy. The landing page has no secrets.

## 4. Neon: database and its two users

At **console.neon.tech**:

1. **New project** → name `astro`, **Region: AWS Asia Pacific (Singapore)**, Postgres 17. The branch called `main` is production.
2. Generate two passwords in your password manager (letters and numbers, 40+ characters): one for **migrator** (updates the database structure during deploys) and one for **astro_web** (what the live app uses).
3. In the project, open **SQL Editor** (left menu). Check the database selector shows `neondb`. Paste this, put your two passwords between the quotes, and press **Run**:

   ```sql
   CREATE ROLE migrator LOGIN PASSWORD 'paste-migrator-password-here';
   GRANT ALL ON SCHEMA public TO migrator;
   GRANT CREATE ON DATABASE neondb TO migrator;  -- lets it keep its record of applied updates
   CREATE ROLE astro_web LOGIN PASSWORD 'paste-astro-web-password-here';
   CREATE EXTENSION IF NOT EXISTS pgcrypto;
   ```

   Create the users here in the SQL Editor, not on Neon's **Roles** page. Users made on the Roles page get administrator powers the app shouldn't have. The last line turns on the database's built-in password hashing, which Astro uses for sign-ins.

   Then clear the editor so the passwords aren't left on screen.
4. Check the result. Run each line on its own in the SQL Editor:

   ```sql
   select rolname, rolsuper from pg_roles where rolname in ('migrator','astro_web');
   select pg_has_role('astro_web', 'neon_superuser', 'member');
   select has_database_privilege('migrator', 'neondb', 'CREATE');
   ```

   The first should list both users with `rolsuper` = `f`, the second should return `f`, and the third should return `t`. If the app's build log ever says `permission denied for database neondb`, run `GRANT CREATE ON DATABASE neondb TO migrator;` in the SQL Editor and retry the build. On the app's first deploy, Cloudflare gives `astro_web` permission to read and write the app's data, and nothing more. Do this step before the app's first deploy (step 9).
5. **Build the two database addresses.** A database address has the user name and password built in. You copy Neon's address once, then make two versions of it: one for `migrator` and one for `astro_web`.

   **a. Copy Neon's address.** On the project dashboard press **Connect**:
   - **Branch:** `main`. **Database:** `neondb`. **Role:** `neondb_owner`.
   - Turn **Connection pooling off**. Hyperdrive does the pooling, so the address must not contain `-pooler`.
   - Copy the address. It has this shape:

     ```
     postgresql://neondb_owner:XXXX@ep-something-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
                  └─ user name ─┘└pw┘└────────── keep everything from the @ onwards ──────────┘
     ```

   **b. Make the two versions in your password manager.** Work inside the password manager, not a notes app or document, so the passwords are never stored anywhere unprotected.
   1. Create an entry named "Astro · Neon migrator address" and paste Neon's address into its notes field.
   2. Select the part between `postgresql://` and the `@`. That's `neondb_owner:` plus Neon's password.
   3. Type `migrator:` followed by the migrator password from item 2 in its place.
   4. Create a second entry, "Astro · Neon astro_web address", paste Neon's address again, and replace the same part with `astro_web:` followed by the astro_web password.

   **Worked example.** Say Neon's address is:

   ```
   postgresql://neondb_owner:npg_Ab12Cd34@ep-cool-river-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```

   and your two passwords are `Q7hT2mVx9KpL4sWe8RbN3cYz6UfJ1dGa5HqM` (migrator) and `Lw3Ez8NcR1vTg6YpK9sMh2QaX5uBj7DfC4Hn` (astro_web). The two addresses are:

   ```
   postgresql://migrator:Q7hT2mVx9KpL4sWe8RbN3cYz6UfJ1dGa5HqM@ep-cool-river-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   postgresql://astro_web:Lw3Ez8NcR1vTg6YpK9sMh2QaX5uBj7DfC4Hn@ep-cool-river-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```

   These are made-up examples; use your own passwords.

   **c. Check each address before using it.**
   - [ ] It starts with `postgresql://migrator:` or `postgresql://astro_web:`.
   - [ ] There's exactly one `:` between the user name and the password, and exactly one `@` after the password.
   - [ ] There are no spaces, and no `<`, `>` or quote marks left over.
   - [ ] The password is letters and numbers only. Characters such as `@`, `/`, `#` or `?` break the address; if yours has any, generate a new password and change it in Neon's SQL Editor with `ALTER ROLE migrator PASSWORD '…';` (or `astro_web`).
   - [ ] The part after the `@` doesn't contain `-pooler`.

   **d. Where each one goes.**
   - **migrator address:** Cloudflare → `astro-api` → build secret `DATABASE_URL_MIGRATOR` (§20; step 9 before Stage 2).
   - **astro_web address:** Cloudflare → Hyperdrive `astro-web` (step 5).
6. **The admin portal's user, `astro_admin`** *(plan 3)*. The portal gets its own database user with fewer permissions than the app: it can manage staff, settings and AI services, read the audit log and count readings, but it can never read journal or check-in notes, or change the database structure.

   > **Do this before the admin portal's pull request is merged.** Merging deploys the app, and the app's database update gives `astro_admin` its permissions only if the user already exists. If it doesn't exist yet, the portal will later fail with `permission denied`.

   1. Generate a third password in your password manager ("Astro · Neon astro_admin password", letters and numbers, 40+ characters).
   2. In **SQL Editor** (database `neondb`), paste this with the password between the quotes, press **Run**, then clear the editor:

      ```sql
      CREATE ROLE astro_admin LOGIN PASSWORD 'paste-astro-admin-password-here';
      ```
   3. Check it (should return `f`, meaning it has no administrator powers):

      ```sql
      select rolsuper from pg_roles where rolname = 'astro_admin';
      ```
   4. Make its address in the password manager the same way as in item 5: a new entry "Astro · Neon astro_admin address", Neon's address with `astro_admin:` and this password in place of `neondb_owner:` and Neon's password. It goes into Hyperdrive `astro-admin` (step 5).
   5. **After the merge** (when the `astro-app` build log shows `migrations: … applied`), check the permissions arrived. This should return `t`:

      ```sql
      select has_table_privilege('astro_admin', 'staff_role', 'SELECT');
      ```

      If it returns `f`, tell Claude: the permissions need a small database update, because the user was created after the app's update ran.

## 5. Cloudflare: Hyperdrive (the app's link to the database)

Hyperdrive keeps the app's connections to Neon fast and keeps the database password out of the code.

**Find it.** Hyperdrive isn't under Workers & Pages. Either:

- open **https://dash.cloudflare.com/?to=/:account/workers/hyperdrive** (pick your account if asked), or
- at **dash.cloudflare.com**, in the left menu open **Storage & databases → Hyperdrive**. Some accounts call it **Postgres & MySQL (Hyperdrive)**.

**Create the configuration.** Press **Create configuration** (top right).

- If it asks what kind of database, choose your own **public database** (Postgres). Don't pick a private database, Tunnel, or a provider such as PlanetScale.
- **Name:** `astro-web`
- **Connection details:**
  - If there's one box for a connection string, paste the **astro_web** address from step 4.
  - If it shows separate boxes (sometimes behind **Manual entry**), copy each part from that address:

    | Box | Value |
    | --- | --- |
    | Database type | PostgreSQL |
    | Host | the part after `@` up to the next `/`, for example `ep-something-123456.ap-southeast-1.aws.neon.tech` |
    | Port | `5432` |
    | Database | `neondb` |
    | User | `astro_web` |
    | Password | the astro_web password |

- Press **Create**. Cloudflare tests the connection before saving. If it fails, check the address has no `-pooler` in it (step 4), then try again without `&channel_binding=require` at the end.

**Copy the ID.** Back on the Hyperdrive page, open `astro-web`. Its **ID** is a 32-character code of letters and numbers on that page. It isn't secret; you'll use it in step 8.

**Turn caching off.** Open `astro-web` → **Settings**. If there's a **Caching** section, switch caching **off** and **Save**. This matters for security: with caching on, a session that was just signed out or revoked can keep working for up to about a minute. Cloudflare's own docs only describe this switch for the command line. If your Settings page has no caching option, send Claude a screenshot of it before the app's first deploy, and Claude will handle it another way.

**The admin portal's configuration** *(plan 3)*. Make a second configuration the same way:

- **Name:** `astro-admin`
- **Connection:** the **astro_admin** address from step 4, item 6 (user `astro_admin`).
- After it's created, turn **caching off** in its **Settings**, for the same reason as above.
- Copy its **ID**. It isn't secret; it goes into `apps/admin/wrangler.jsonc` (step 8).

## 6. Cloudflare: Turnstile (bot check on forms)

At **dash.cloudflare.com** → **Turnstile → Add widget**:

- **Widget name:** `Astro`
- **Hostnames:** `astroapp.midnightpoetry.studio` and `astro.midnightpoetry.studio`
- **Widget mode:** Managed
- **Create**

Copy the **site key** (public, for step 8) and the **secret key** (save it in your password manager, for step 9). Turnstile protects sign-up, sign-in, password resets and a guest's first draw of the day.

## 7. Resend: email for accounts

Astro sends sign-up confirmations, password resets, and a heads-up when someone tries to sign up with an email that already has an account.

At **resend.com**:

1. **Domains → Add domain** → `app.midnightpoetry.studio` (the sending address's domain), region nearest Singapore. Add the DNS records Resend shows in Cloudflare (**your domain → DNS → Records → Add record**, copying each type, name and value exactly), or let Resend add them for you if it offers to connect to Cloudflare. Wait until Resend shows the domain as **Verified**.
2. **API Keys → Create API key** → name `astro-app`, **Permission: Sending access**, domain `app.midnightpoetry.studio`. Save the key in your password manager (step 9).

Emails come from `astro-noreply@app.midnightpoetry.studio` (set in step 8). Resend only sends from a domain it has verified, so the domain in Resend must be exactly `app.midnightpoetry.studio`.

## 8. GitHub: Hyperdrive ID, Turnstile site key and sending address

**Done (27 Nov; Hyperdrive re-created).** `apps/app/wrangler.jsonc` now holds:

- Hyperdrive ID `4d9c841ffad3409481d1af745953ef02`;
- Turnstile site key `0x4AAAAAAGT4jVGbsgfhz3rb`;
- sending address `Astro <astro-noreply@app.midnightpoetry.studio>`.

None of these is secret. You only need this step again if you recreate the Hyperdrive configuration or the Turnstile widget, or change the sending address.

**Admin portal** *(plan 3)*: **done (27 Nov).** `apps/admin/wrangler.jsonc` holds the `astro-admin` Hyperdrive ID `18eb9498901c42c583b497e85f2e8547`. Its Turnstile site key and sending address are the same as the app's.

To change them later, send the new values to Claude, or edit the file on github.com:

- Open `sxingxian/astro` → `apps/app/wrangler.jsonc` → the **pencil** (Edit).
- Change the value between the quotes, keeping every quote mark and comma.
- **Commit changes…** → **Create a new branch for this commit and start a pull request** → **Propose changes** → **Create pull request**.
- When the **verify** check is green, **Merge pull request → Confirm merge**.

## 9. Cloudflare: app Worker `astro-app`

> **Retired in Stage 2 (§20).** This section records how `astro-app` was first set up. The app now runs on `astro-api` (§18–§20), which also runs the database updates.

> **Plan:** the app runs on **Workers Free**. Cloudflare allows 64 MiB per Worker on both plans (the app is about 18 MiB) and 10 ms of processing time per request on Free. Sign-in password checks run inside the database, so they don't use that time. After the first deploy, check step 15. If pages regularly go over 10 ms, tell Claude.

Do steps 4–8 first.

At **dash.cloudflare.com** → **Workers & Pages → Create → Import a repository** → `sxingxian/astro`:

- **Project name:** `astro-app` (exactly this)
- **Build command:** `pnpm install --frozen-lockfile && pnpm cf:build:app`
- **Deploy command:** `pnpm db:migrate && pnpm cf:deploy:app`. The first half updates the database structure before each deploy.
- **Root directory:** `/`

Open the Worker → **Settings → Build**:

- **Git branch (production):** `main`
- **Non-production branch builds: off.** The build holds the database's migrator password, so it must only ever build reviewed code from `main`.
- **Build variables and secrets:**
  - add `NODE_VERSION` = `22` (Text);
  - add `DATABASE_URL_MIGRATOR` (**Secret**) = the **migrator** address from step 4.
- **Build watch paths → Include:** `apps/app/*`, `packages/*`, `package.json`, `pnpm-lock.yaml`, `turbo.json`

Then **Settings → Variables and Secrets → Add**, choosing type **Secret** for each:

| Name | Value |
| --- | --- |
| `BETTER_AUTH_SECRET` | a new 64-character value from your password manager, letters and numbers |
| `TURNSTILE_SECRET_KEY` | Turnstile secret key (step 6) |
| `RESEND_API_KEY` | Resend API key (step 7) |
| Stripe keys | not here: see §22 (test, then live) for each name and which Worker it goes on |

AI company keys are **not** Cloudflare secrets. You add them in the admin portal (step 12), where they're encrypted before they're stored.

**What `BETTER_AUTH_SECRET` is for.** Hashing passwords in the database (Workers Free) didn't remove the need for it, because it does other jobs:

- **Signs sign-in cookies.** The app can tell a real session from a forged one.
- **Signs email links.** Confirmation and password-reset links can't be faked or altered.
- **Encrypts 2-step sign-in.** Each member's authenticator key and backup codes are encrypted with it before they're stored, so someone who copied the database still couldn't produce their codes.

Treat it like a master key:

- Make it once, keep it in your password manager, and never change it casually. Changing it signs everyone out and breaks every member's 2-step sign-in.
- If it may have leaked, tell Claude. Better Auth can switch to a new secret while still accepting the old one, but the app needs a small change to do that safely.

Finally, **Deployments → Retry build** (or merge any pull request). In the build log you should see `migrations: N applied`, then the deploy. The address `astroapp.midnightpoetry.studio` is created on that first deploy.

If the first build ran before the settings were in place, it may have failed or the app may show an error page. That's expected: the app refuses to run on its real address while a secret is missing. Add what's missing and press **Retry build**.

The app's other settings (address, sending email, Turnstile on, leaked-password check on) live in `apps/app/wrangler.jsonc`, because each deploy replaces settings typed into the dashboard with the file's. Only secrets go in the dashboard.

**Never put the migrator address or Stripe keys anywhere except the Cloudflare secret fields above, and AI keys anywhere except the admin portal's AI settings.**

## 10. Database updates (nothing to do)

Cloudflare updates the database structure on every `astro-api` deploy (`pnpm db:migrate` in the deploy command; before Stage 2 this was `astro-app`'s). You don't run anything. A few things worth knowing:

- If an update fails, the deploy stops and the current version keeps serving.
- Every update is written so the current version and the new one both work during the switch.
- Before a big change, Claude will say so. Make a restore point first: Neon → **Branches → Create branch** from `main`.
- The admin Worker (`astro-admin`) never changes the database structure. Only `astro-api` does, so deploy order matters once: see step 14.
- Plan 4 · Part 1 moves readers to their own table and adds the reader's log. While the previous app version is still serving, team invitations for portal roles keep working; reader invitations wait until the new version is live (a minute or two), because they now include the reader guidelines.

## 11. Stripe *(plan 4 · part 2)*

Create and activate the Stripe account (business details, bank account) at **dashboard.stripe.com**. Everything else, the keys, the webhook and which Worker each one goes on, is in **§22**, for test mode and for going live. (An earlier version of this section listed other webhook events and one combined key: follow §22 instead.)

## 12. AI services: AI Gateway and keys *(plan 3; AI readings themselves arrive in plan 4)*

1. At **dash.cloudflare.com** → **AI → AI Gateway → Create gateway** → name `astro` (exactly this; the address in `apps/admin/wrangler.jsonc` ends in `/astro`). Turn on **rate limiting**. Leave **Authenticated gateway** off. *Optional:* without a working gateway (none named `astro`, or one that asks for a Cloudflare token), Anthropic, OpenAI and Google are called directly instead, so tests and readings still work; you just don't see their usage in the gateway.
2. At each AI company you want, create an API key and set a **monthly spending limit** on their website. Each reading uses three different companies, so plan on at least three, and four or more so one outage doesn't pause readings. Anthropic, OpenAI and Google go through the gateway; any other OpenAI-compatible service (for example Mistral or DeepSeek) is added as an "Other service" with its https address.
3. Add each key in the admin portal: **AI settings → Add a service**. Saving a key asks for your authenticator code, emails you, and is written to the audit log. Keys are encrypted with `AI_KEY_ENCRYPTION_KEY` (step 14) before they're stored, and only their last 4 characters are ever shown again.
4. Press **Test** on each service, then choose a main service and 2 fallbacks for the writer and both checkers, and **Save roles**. The banner turns **Ready** when every role has 3 tested services across at least 3 companies.

   - **Cloudflare Workers AI** needs nothing set up: choose the type **Cloudflare Workers AI (built in)**, pick a model (the suggestions run on the free plan; any other name starting `@cf/` can be typed), and set **Company** to the model's maker (for example Google for Gemma, Z.ai for GLM, NVIDIA for Nemotron), not Cloudflare. It runs through both Workers' `AI` binding (already in their `wrangler.jsonc`), with no key, and doesn't need the AI Gateway from step 1; its usage shows under **AI → Workers AI**. The free plan allows 10,000 neurons a day and then stops until 00:00 UTC, so it suits a fallback. Some models (Kimi K2.6, Kimi K2.7 Code, GLM-5.2) need Workers Paid: their test says "Model not on this plan".
   - To fix a service, use **Edit** (name, company, model, address, on or off) or **Replace key**. **Delete** erases the service and its key and leaves its role spots empty: choose other services for them and **Save roles** again.

## 13. Card art: R2 *(later plan)*

The app currently draws cards as line art, so nothing is needed yet. When the final artwork is ready: **dash.cloudflare.com → R2 → Create bucket** `astro-card-art`, location hint Asia-Pacific. Leave public access off; the app serves the images itself.

## 14. Admin portal: Worker `astro-admin` *(plan 3)*

Do steps 4 (item 6), 5 and 8 for the portal first. Then, in this order:

**a. Cloudflare Access first** (keeps everyone but staff away from `/admin` before the portal exists). At **dash.cloudflare.com → Zero Trust** (the first visit asks you to pick a team name and the **Free** plan, which covers up to 50 people; it may ask for a card but doesn't charge) → **Access** (some accounts: **Access controls**) → **Applications → Add an application → Self-hosted**:

- **Application name:** `Astro admin`
- **Application domain:** `astro.midnightpoetry.studio`, **path** `admin*`
- **Session duration:** 8 hours
- **Policy:** name `Staff`, action **Allow**, include **Emails** = your address and each staff member's (owner, admins, moderators). Readers never need this: they work in the app.
- Save. Check: open `https://astro.midnightpoetry.studio/admin` in a private window. Cloudflare's sign-in page should appear.

**b. Generate the AI key encryption key.** In your password manager, generate a value of **exactly 64 characters, numbers only** and save it as "Astro · AI key encryption key". (Numbers only, because the portal reads it as hexadecimal.) Treat it like `BETTER_AUTH_SECRET`: if it's ever changed, every AI key must be entered again.

**c. Create the Worker.** **Workers & Pages → Create → Import a repository** → `sxingxian/astro`:

- **Project name:** `astro-admin` (exactly this)
- **Build command:** `pnpm install --frozen-lockfile && pnpm cf:build:admin`
- **Deploy command:** `pnpm cf:deploy:admin` (no database update: `astro-api` does that)
- **Root directory:** `/`

Then **Settings → Build**:

- **Git branch (production):** `main`. **Non-production branch builds: off.**
- **Build variables:** `NODE_VERSION` = `22`
- **Build watch paths → Include:** `apps/admin/*`, `packages/cards/*`, `packages/copy/*`, `packages/db/*`, `packages/meanings/*`, `packages/server/*`, `packages/tokens/*`, `packages/config/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `turbo.json`
- **Build watch paths → Exclude:** `*.md`, `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*/test/*`, `*/e2e/*`
- **Build cache:** on

And **Settings → Variables and Secrets → Add**, type **Secret** for each:

| Name | Value |
| --- | --- |
| `BETTER_AUTH_SECRET` | **the same value as `astro-app`'s** (accounts are shared; portal sessions are kept separate anyway) |
| `AI_KEY_ENCRYPTION_KEY` | the 64-digit value from b |
| `RESEND_API_KEY` | a second Resend key named `astro-admin` (same settings as step 7), so either can be revoked alone |
| `TURNSTILE_SECRET_KEY` | the same Turnstile secret key as the app (step 6) |

**Deployments → Retry build.** The portal then answers at `astro.midnightpoetry.studio/admin`, behind Access; everything else at that address stays the landing page.

**Order the first time:** the `astro-app` deploy that includes the portal's database update must have run before the portal is used. Merging the admin portal pull request does that (check `astro-app` → **Deployments** shows it finished), then retry the `astro-admin` build if it ran first.

**d. Make yourself the owner (once).** The portal has no sign-up: everyone joins by invitation, and the first owner is set by hand.

1. Sign up on the app (`astroapp.midnightpoetry.studio`) with your email, if you haven't already, and confirm it.
2. In Neon's **SQL Editor**, with your email between the quotes, press **Run**:

   ```sql
   insert into staff_role (user_id, role, granted_at) select id, 'owner', now() from "user" where email = 'your-email@example.com';
   ```

   It should say `INSERT 0 1`. There can only ever be one owner; running it again with another email fails on purpose.
3. Open `astro.midnightpoetry.studio/admin`, pass Cloudflare Access, sign in with your app email and password, and set up your authenticator app when asked. Every portal change after that needs a code from it.
4. Invite the rest of the team from **Team and roles**. Each invitee accepts in the app (with 2-step sign-in on), and you add their email to the Access policy in a.

**e. Text publishing: the landing Deploy Hook** *(plan 3, part B)*. The landing page is static: when you publish landing text in the portal, Cloudflare rebuilds it with the new wording built in (about 5 minutes). The rebuild is started through a Deploy Hook, a private address that starts a build when called. **Do this before merging the Part B pull request**, because the portal refuses to start on its real address without it.

1. Cloudflare → **Workers & Pages** → `astro-landing` → **Settings → Builds → Deploy Hooks**: name `Publish text`, branch `main` → **Create**. Copy the address it shows.
2. Cloudflare → `astro-admin` → **Settings → Variables and Secrets → Add**: type **Secret**, name `LANDING_DEPLOY_HOOK_URL`, value the address you copied → **Save**. Also save it in your password manager as "Astro · landing Deploy Hook".
3. Never paste that address anywhere else (chat, email, GitHub, screenshots): anyone who has it can start builds. The portal never shows it. If it ever leaks, delete the hook in step 1, make a new one and replace the secret.

**f. The landing build's wording source** *(plan 3, part B)*. Every landing build now reads the published wording from the app (`astroapp.midnightpoetry.studio/api/copy/landing`), so a code change never undoes published text. That address only exists once the Part B version of `astro-app` is deployed, so for the first deploy:

1. **Before merging the Part B pull request:** Cloudflare → `astro-landing` → **Settings → Build → Build variables → Add**: `COPY_SOURCE` = `defaults`. (The build then uses the default wording without asking the app.)
2. Merge. Wait until `astro-app` → **Deployments** shows the new version finished.
3. Open `https://astroapp.midnightpoetry.studio/api/copy/landing` in your browser: an empty page is right (nothing published yet). An error page means the app deploy hasn't finished.
4. Back in `astro-landing` → **Settings → Build → Build variables**, **delete** `COPY_SOURCE`, then **Deployments → Retry build**. It should finish, with a line `fetch-copy: nothing published yet` in the build log.

From then on, if the app can't be reached during a landing build, that build fails and the current landing page keeps serving. It never quietly goes back to default wording.

**Node version:** the landing build needs Node 22.18 or newer (`NODE_VERSION` = `22` gets the newest 22). If a build log ever says it needs a newer Node, set `NODE_VERSION` to `22.18.0` or later.

**Optional extra protection.** `/api/copy/landing` is public (it only holds wording that's already on the landing page). If you'd like a limit on it anyway: Cloudflare → `midnightpoetry.studio` → **Security → WAF → Rate limiting rules → Create rule**: name `copy endpoint`, **URI Path equals** `/api/copy/landing`, hostname `astroapp.midnightpoetry.studio`, **30 requests per 10 seconds** per IP, action **Block** for 10 seconds. The Free plan includes one such rule.

## 15. After the first deploy: checks

All of these are done in a browser.

**Landing page:**

- [ ] `https://astro.midnightpoetry.studio` loads.
- [ ] At **securityheaders.com**, scan `https://astro.midnightpoetry.studio`: grade **A**, with Content-Security-Policy and Strict-Transport-Security listed.
- [ ] On a phone: nothing scrolls sideways, and the cards fit.
- [ ] With **Reduce Motion** on (iPhone: Settings → Accessibility → Motion), nothing animates and every section shows.
- [ ] Using only the keyboard, the first Tab shows "Skip to content".

**App:**

- [ ] Cloudflare → `astro-api` → **Deployments** → latest build log shows `migrations: N applied` before the deploy.
- [ ] Sign up, confirm the email (it arrives from your Resend domain), turn on 2-step sign-in, sign out, and sign back in with a code.
- [ ] The Turnstile check appears on sign-up, sign-in and a guest's first draw.
- [ ] Draw today's card as a guest and as a member. Drawing again the same day returns the same reading.
- [ ] After a reading, the Verify screen shows "Matches ✓".
- [ ] At **securityheaders.com**, scan `https://astroapp.midnightpoetry.studio/today`: Content-Security-Policy is listed and contains `nonce-` and `frame-ancestors 'none'`.
- [ ] **Workers Free check:** a day after launch, open Cloudflare → `astro-api` → **Observability**. CPU time per request should stay under 10 ms for sign-in and the main pages. If it regularly doesn't, tell Claude.

**Admin portal** *(plan 3)*:

- [ ] Open `https://astro.midnightpoetry.studio/admin` in a private window: Cloudflare Access's sign-in page appears, not the portal.
- [ ] After passing Access, sign in as the owner with your authenticator code; the menu shows Dashboard, AI settings, Site settings, Users, Team and roles and Audit log.
- [ ] Signed in to the portal, open your browser's developer tools → **Network**, reload, and click the page's first request: its response headers include `Content-Security-Policy`, `X-Robots-Tag: noindex` and `Cache-Control: no-store`. (Online scanners only see Access's sign-in page, so use the browser here.)
- [ ] Neon: `select has_table_privilege('astro_admin', 'staff_role', 'SELECT');` returns `t` (step 4, item 6).
- [ ] **Audit log** lists your sign-in.
- [ ] **AI settings:** add one service with a real key and press **Test**: "Test passed". The email "an AI service key was changed" arrives.
- [ ] **Site settings:** turn **Maintenance mode** on (it asks for a code); within a minute `astroapp.midnightpoetry.studio` shows "Astro is resting for a moment". Turn it off again.
- [ ] **Text → Landing page:** change the small note under the hero buttons, **Save draft**, **Publish 1 change**. The portal says the rebuild started; `astro-landing` → **Deployments** shows a new build. About 5 minutes later the landing page shows the new note, and its footer shows the new version (for example `v3`). Then change it back (or **Restore** the earlier version) and publish again after 2 minutes.
- [ ] **Text → App:** change a heading, press **Preview in the app**: the app opens with a gold "Preview, not live" bar and your wording. **Publish**; within a minute the app shows it without the bar. Restore the earlier version afterwards.
- [ ] **Card library** (owner): change one card's summary, publish with your code; within a minute that card's reveal in the app shows it. Signed in as an admin, the screen has no editing buttons.
- [ ] **Audit log** lists "Text published" entries, with the rebuild's response for landing publishes. The Deploy Hook address appears nowhere in the portal.

**Readers and legal pages** *(plan 4 · part 1)*:

- [ ] **Before public launch:** portal → **Text → Legal**. Replace the placeholder **Terms of use**, **Privacy notice** and **Reader guidelines** with your real wording (have them reviewed), and publish each. Within a minute `https://astroapp.midnightpoetry.studio/terms`, `/privacy` and `/reader-guidelines` show them with "Last updated".
- [ ] The privacy notice says that readers' logs are kept in Astro's database, that only the reader can see them in the app, and that deleted entries can stay in the database provider's restore history for a while (see the note below).
- [ ] The app's sign-up page links to the app's own Terms and Privacy pages, and no app page links to the landing site.
- [ ] **Invite a reader:** portal → **Team and roles → Add someone → Invite by email**, role **Reader**. Open the email's link, sign in or create the account, turn on an authenticator, and accept: the reader guidelines appear first, and **Accept** works only after ticking "I agree". The app now shows **Desk** (phones) or **Reader → My log** (desktop).
- [ ] **Offer a role to an existing account:** portal → **Users**, find the account, **Offer a role** (or Team → **Existing account**). The email links to `/offer`; accepting there needs an authenticator and, for the reader role, the guidelines. Team lists the offer with **Withdraw offer** until it's accepted.
- [ ] **Owner as a reader:** Team → your row → **Add reader role** (asks for your code). In the app, Desk asks you to agree to the guidelines before showing My log.
- [ ] Signed in as an **admin**, Team doesn't offer **Add reader role** on staff rows, and an offer of Moderator + Reader is refused: only the owner gives staff the reader role.
- [ ] **My log:** record a reading, open it again and edit the note, **Download CSV**, then delete it. The audit log shows "A reader downloaded their log" with a count and nothing else.
- [ ] Re-publish the reader guidelines: a reader's Desk asks them to agree again.
- [ ] Account → **Give up reader role**: Desk disappears straight away.
- [ ] Neon → **SQL Editor**: `select has_table_privilege('astro_admin', 'reader_log_entry', 'SELECT');` returns `f`. The portal can't read readers' logs.

**About readers' logs:** they're kept in an ordinary database table. Astro only shows each reader their own entries, in the app; the portal can't read them, and staff can't see them even if they're readers too. Anyone with direct access to the Neon project could, so keep Neon access to yourself. A deleted entry is gone from Astro straight away, but can remain in Neon's point-in-time restore history until that window passes (its length depends on your Neon plan).

**Paid readings** *(plan 4 · part 2)*:

- [ ] Buy an AI reading in Stripe test mode; it appears in the journal and the admin portal.

## 16. Rolling back

- **A Worker:** Cloudflare → the Worker → **Deployments** → pick the previous version → **Rollback**. Instant, no rebuild.
- **The database:** updates aren't undone automatically. They're written so the previous app version still works with them. If data must be restored, use Neon → **Restore** (to a point in time) or the branch you made before a big change.

## 17. Data Worker `astro-api` (free-plan Stage 0: measurement)

> **Done; superseded by §18** (its settings, secrets and build steps still apply). **Why:** on Workers Free each request may use 10 ms of processing time, and the Next.js app uses far more. The data Worker is the first piece of the fix (design: `docs/spec/2026-11-27-free-plan-architecture-design.md`). In this stage it only answers `astroapp.midnightpoetry.studio/api/v2/…`, so its real processing time can be read before any page changes. The app itself is untouched.

At **dash.cloudflare.com** → **Workers & Pages → Create → Import a repository** → `sxingxian/astro`:

- **Project name:** `astro-api` (exactly this)
- **Build command:** `pnpm install --frozen-lockfile && pnpm cf:build:api`
- **Deploy command:** `pnpm cf:deploy:api` (no database updates: the app's deploy does those)
- **Root directory:** `/`

Open the Worker → **Settings → Build**:

- **Git branch (production):** `main`
- **Non-production branch builds: off.**
- **Build variables and secrets:** add `NODE_VERSION` = `22` (Text). Nothing else: this build needs no database password.
- **Build watch paths → Include:** `apps/api/*`, `apps/app/lib/*`, `packages/*`, `package.json`, `pnpm-lock.yaml`, `turbo.json`

Then **Settings → Variables and Secrets → Add**, choosing type **Secret** for each:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the **astro_web** database address from step 4 (the one you gave Hyperdrive in step 5). It must be the Neon project and database where Astro's data actually lives. |
| `BETTER_AUTH_SECRET` | **the same value** as `astro-app`'s, from your password manager (Cloudflare never shows a saved secret again). The data Worker uses it to recognise the app's sign-in cookie. |
| `PASS_SECRET` | a **new** 64-character value from your password manager, letters and numbers. It signs the 5-minute pass. Changing it later only makes everyone's next request check the database once. |

Finally, **Deployments → Retry build**. The deploy creates the route `astroapp.midnightpoetry.studio/api/v2/*`; every other address keeps going to `astro-app`.

**Check it:** open `https://astroapp.midnightpoetry.studio/api/v2/health`. It should show `{"ok":true}`.

**Measure (then tell Claude):**

1. Sign in to the app in the same browser.
2. Open `https://astroapp.midnightpoetry.studio/api/v2/today` and reload it about ten times over a minute. You should see your Today data as text. (A page saying `signed_out` means the sign-in cookie wasn't sent: sign in again.)
3. Tell Claude. Claude reads each request's processing time in **astro-api → Observability** and decides with you whether to go on to Stage 1 (the gate: under 6 ms for ordinary requests).

To remove it again: **astro-api → Settings → Delete**. The app is unaffected.

## 18. Free-plan Stage 1: the app moves to `astro-api`

> **Why:** the app's pages become pre-built files and its data comes from `astro-api`, so each request fits Workers Free's 10 ms (design: `docs/spec/2026-11-27-free-plan-architecture-design.md`). The reader pages (Desk, My log, invitations, role offers, reader guidelines) aren't rebuilt yet: `astro-api` passes them to `astro-app` unchanged. Nothing changes in the database, so going back is two clicks (below).

**What people notice:** about a minute when the app doesn't load, while its address moves. Everyone stays signed in.

### Before you say "merge"

1. **astro-api → Settings → Variables and Secrets → Add**, type **Secret**, the same values as `astro-app`'s (from your password manager):

   | Name | Value |
   | --- | --- |
   | `RESEND_API_KEY` | the same as `astro-app` |
   | `TURNSTILE_SECRET_KEY` | the same as `astro-app` |

   `DATABASE_URL`, `BETTER_AUTH_SECRET` and `PASS_SECRET` are already there from Stage 0. The other settings (sender address, Turnstile site key and so on) come with the code.
2. **astro-api → Settings → Build → Build watch paths → Include:** replace the list with `apps/api/*`, `apps/web/*`, `apps/app/*`, `packages/*`, `package.json`, `pnpm-lock.yaml`, `turbo.json`.
3. Tell Claude these are done.

### The move

1. Say **"merge"**. Cloudflare builds both Workers (2–4 minutes). `astro-app` should keep serving the app until the address moves. **If the app stops loading and `astro-api`'s build isn't finished yet,** do step 2 of "Going back" below at once (it puts the address back on `astro-app`), then tell Claude.
2. Open **astro-api → Deployments** and wait for the newest build to finish.
   - **It says Success:** the address has moved by itself. Go to step 3.
   - **It failed with a message about the domain being in use:** move it by hand (about 30 seconds without the app):
     1. **astro-app → Settings → Domains & Routes** → `astroapp.midnightpoetry.studio` → **⋯ → Remove**.
     2. **astro-api → Settings → Domains & Routes → Add → Custom domain** → `astroapp.midnightpoetry.studio` → **Add**.
     3. Later, **astro-api → Deployments → Retry build**. It should now say Success.
3. **astro-app → Settings → Domains & Routes** should list no `astroapp…` address. If it still does, remove it (**⋯ → Remove**). `astro-app` keeps running with no address of its own; only `astro-api` can reach it.
4. If **astro-api → Settings → Domains & Routes** still lists the Stage 0 route `astroapp.midnightpoetry.studio/api/v2/*`, remove it.

### Check it

In a private window:

1. `https://astroapp.midnightpoetry.studio/api/health` shows `{"ok":true}`.
2. `https://astroapp.midnightpoetry.studio/today` shows Today. Draw a guest card.
3. Sign in. Draw today's one card and today's three cards. Open Today, the journal, a reading, Patterns and Account.
4. Sign out, then sign in again. If your account uses two-step, sign in with it once.
5. As a reader: open the Desk and My log (these still come from `astro-app`).
6. Tell Claude. Claude reads each request's processing time in **astro-api → Observability**. The gate: ordinary requests under 6 ms; draw start, sign-in and the first page after a quiet spell under 10 ms; no "exceeded CPU" errors. **If any of those is regularly over 10 ms, or people see errors, go back** (below).

### Going back (if something is wrong)

Two clicks, nothing to rebuild. Everyone stays signed in, because both Workers use the same sign-ins in Neon.

1. **astro-api → Settings → Domains & Routes** → `astroapp.midnightpoetry.studio` → **⋯ → Remove**.
2. **astro-app → Settings → Domains & Routes → Add → Custom domain** → `astroapp.midnightpoetry.studio` → **Add**.
3. **astro-api → Settings → Builds → Disable builds: on.** Otherwise the next change to the code (even an automatic package update) rebuilds `astro-api`, and its build takes the address back. Turn it off again once Claude has the fix.

`astro-app` still has every page, so the app works as before. Then tell Claude.

## 19. Free-plan Stage 2: the reader pages move to `astro-api`

> **Why:** Desk, My log, invitations, role offers and the reader guidelines were the last pages still served by the old app (`astro-app`) through `astro-api`. They are now pre-built pages with their data from `astro-api`, so the old app no longer serves any page. Nothing changes in the database.

**Nothing to do in Cloudflare.** Say **"merge"**; `astro-api` rebuilds as usual (2–4 minutes). `astro-app` keeps building, because its deploy still runs the database migrations; the last Stage 2 change moves those to `astro-api` and retires it.

**Check afterwards** (as a reader, in a normal browser window):

1. Open **Desk**, then **My log**. Record a reading, open it again, change it, then delete it.
2. Tap **Download CSV**: a file downloads.
3. Open **Account**: the reader section is there. (Don't give the role up unless you mean to.)
4. Tell Claude. Claude checks **astro-api → Observability** for errors and processing time on the new reader requests.

**Going back:** tell Claude, who reverts this change (a new PR). Until Stage 2 finishes, the §18 way back (putting the address back on `astro-app`) still works too, because `astro-app` still has every page.

## 20. Free-plan Stage 2, last step: database updates move to `astro-api`; `astro-app` is retired

> **Why:** `astro-app` no longer serves any page (§19). Its only remaining job was running the database updates on each deploy. That moves to `astro-api`, and `astro-app` stops building. The old Next.js code is removed from the repository.

**Do these in the browser before saying "merge"** (about 5 minutes). Order matters: `astro-app`'s build would fail on the new code, and `astro-api` must be able to run the updates.

1. Find the **migrator address** in your password manager (step 4: it starts `postgresql://migrator:`). Cloudflare never shows a saved secret again, so it can't be copied from `astro-app`. If you don't have it, tell Claude: a new password can be set in Neon without changing anything else.
2. **astro-api → Settings → Build:**
   - **Build variables and secrets → Add**: name `DATABASE_URL_MIGRATOR`, type **Secret**, value = the migrator address → **Save**.
   - **Deploy command → Edit:** `pnpm db:migrate && pnpm cf:deploy:api` → **Save**. The first half updates the database structure before each deploy; if it fails, nothing is deployed.
   - **Non-production branch builds:** check it is **off**. The build now holds the migrator password, so it must only ever build reviewed code from `main`.
   - **Build watch paths → Include** (replace the list): `apps/api/*`, `apps/web/*`, `apps/app/*`, `packages/*`, `package.json`, `pnpm-lock.yaml`, `turbo.json`
3. **astro-app → Settings → Build → Git repository → Disconnect.** It stops building on every merge. (The Worker itself stays for now, with no address and no traffic.)
4. Tell Claude these are done; then say **"merge"**.

**Check afterwards:**

1. **astro-api → Deployments →** the new build's log shows `migrations: 0 applied` (or a number) before the deploy, and the deploy succeeded.
2. Open the app, draw a card, open Journal and Account: everything works as before.

**A week later (optional):** **astro-app → Settings → Delete** removes the retired Worker and its old secrets. Before that, if something goes wrong, tell Claude: the previous code is still in the repository history.

## 21. Fewer builds on the free plan

**Why:** Workers Builds on the free plan has a monthly limit on build minutes, and builds pause once it's reached. Until now each Worker rebuilt whenever anything under `packages/` changed, so most merges rebuilt all three Workers (landing, app and admin), and also rebuilt for test-only changes. Now each Worker rebuilds only when something it actually uses changes. Tests still run on every pull request in GitHub, and each Cloudflare build still runs them before it deploys.

A Worker rebuilds when a merge changes at least one file that matches its **Include** list and isn't on its **Exclude** list.

For each Worker below: **Workers & Pages →** the Worker **→ Settings → Build**, then edit **Build watch paths** and **Save**.

| Worker | Include (replace the list) |
|---|---|
| `astro-landing` | `apps/landing/*`, `packages/cards/*`, `packages/copy/*`, `packages/tokens/*`, `packages/ui/*`, `packages/config/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `turbo.json` |
| `astro-admin` | `apps/admin/*`, `packages/cards/*`, `packages/copy/*`, `packages/db/*`, `packages/meanings/*`, `packages/server/*`, `packages/tokens/*`, `packages/config/*`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `turbo.json` |
| `astro-api` | keep as it is: the app uses every shared package |

**Exclude**, the same for all three: `*.md`, `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*/test/*`, `*/e2e/*`

While there, check **Build cache: on** for each one. It makes each build faster by reusing the installed packages.

**Check afterwards:** nothing to do now. On the next merge, look at **Deployments** for each Worker: only the Workers that merge affects should show a new build.

If a later change makes a Worker use another shared package, its Include list grows to match. Claude will say so in that pull request.

## 22. Paid AI readings (Stripe)

> **Why:** people can pay for one question, pick their cards, and get a reading written by one AI and checked by two others. Payments go through Stripe. Every payment ends with a delivered reading or a full refund. Stripe has two modes, each with its own keys, webhook and prices: **Test** (sandbox, test cards, no money) and **Live** (real money). Astro keeps both; **Portal → Pricing → Stripe mode** picks which one sells. In Test mode only staff can buy; everyone else sees "AI readings are paused".

**Do steps 1–4 in the browser before saying "merge"** (about 15 minutes). The queue must exist before the merge, or both Workers' deploys fail. Keep each key and secret in your password manager as you go: Stripe and Cloudflare show them only once.

1. **Stripe (sandbox):** sign in at dashboard.stripe.com and make sure **Test mode** is on.
   - **Settings → Business → Public details:** business name **Astro**, statement descriptor **ASTRO READING**.
   - **Developers → API keys → Create restricted key**, named `astro-api`, with exactly: **Checkout Sessions: Write**, **Refunds: Write**, **Payment Intents: Write**. Everything else stays **None**. (Write, not Read: the app charges a held card once the reading is delivered, and lets the hold go if it isn't. See §33.) Copy the key (it starts `rk_test_`).
   - **Create restricted key** again, named `astro-admin`, with exactly: **Products: Write**, **Prices: Write**. Copy it.
   - **Developers → Webhooks → Add endpoint:** address `https://astroapp.midnightpoetry.studio/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.expired`, `charge.refunded` and `refund.updated`. Open the new endpoint and copy its **Signing secret** (it starts `whsec_`).
2. **Cloudflare → Storage & databases → Queues → Create queue:** name `astro-readings` → **Create**. (Free plan. Readings are written one step per message, and the 5-minute sweep that looks after stuck, unpaid and unpicked readings runs through it too, so Astro needs none of the account's 5 scheduled jobs. It uses about 900 of the 10,000 free queue operations a day.)
3. **Workers & Pages → astro-api → Settings → Variables and secrets → Add**, each as type **Secret**:
   - `STRIPE_TEST_SECRET_KEY` = the `astro-api` restricted key (`rk_test_…`).
   - `STRIPE_TEST_WEBHOOK_SECRET` = the webhook signing secret.
   - (Already added them as `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` from the first version of this section? They still work, as test keys. Nothing to change.)
   - `AI_KEY_ENCRYPTION_KEY` = **the same 64-digit value astro-admin has**, from your password manager. The app needs it to use the AI keys you saved in the portal. A different value means every AI reading is refunded.
4. **Workers & Pages → astro-admin → Settings → Variables and secrets → Add:** `STRIPE_TEST_PRICES_KEY`, type **Secret**, = the `astro-admin` restricted key (`rk_test_…`). (An existing `STRIPE_PRICES_KEY` still works as the test key.)
5. Tell Claude these are done; then say **"merge"**. The database update runs by itself in astro-api's build (§20).

**After the merge:**

1. **Portal → Pricing** (owner): it opens in **Test** mode, on **Test prices**. Enter the four AI reading prices (One card and Three pairs, in SGD and USD) → **Save and sync to Stripe** → your code. Each row should say **Synced**. Then turn **AI readings on sale** on and **Save** (your code again). Until then, Ask says "AI readings are paused". To test-buy, your own account needs a portal role (owner, admin or moderator): the Ask form then says "Test mode" and takes test cards.

**Check afterwards** (still in test mode; Stripe's test cards take no money):

1. In the app, ask a question and pay with card **4242 4242 4242 4242** (any future date, any 3 digits). Pick your cards: the reading appears within about a minute, and Journal shows it under **Paid questions**.
   Then pay again with the declined card **4000 0000 0000 0002**: Stripe says the card was declined, and nothing changes in Astro.
2. **Portal → Orders and refunds:** on the first order, **Refund** → a reason and your code. It shows **Refunding**; reload after a minute and it shows **Refunded**. Stripe → **Payments** shows the refund, and you get the "refund made" email.
3. If a reading doesn't arrive: **Portal → AI settings** → **Test** each service. A failed test there is the usual cause.

**Going live (later, not now):** only after the real Terms, Privacy and refund policy are published. Then, in the browser.

Live mode needs **three live values, on two Workers**. Each name below is exact: a Worker ignores any name it doesn't expect, so a misspelt or misplaced key leaves that mode off without an error.

| Name (type **Secret**) | Goes on | Value | Stripe permissions |
|---|---|---|---|
| `STRIPE_LIVE_SECRET_KEY` | **astro-api** only | live restricted key `astro-api` (`rk_live_…`) | Checkout Sessions: Write, Refunds: Write, Payment Intents: Write |
| `STRIPE_LIVE_WEBHOOK_SECRET` | **astro-api** only | the **live** endpoint's signing secret (`whsec_…`) | none (it's not a key) |
| `STRIPE_LIVE_PRICES_KEY` | **astro-admin** only | live restricted key `astro-admin` (`rk_live_…`) | Products: Write, Prices: Write |

1. **Stripe:** switch the dashboard to **Live mode** and finish account activation. Then, still in Live mode:
   - **Developers → API keys → Create restricted key** `astro-api`, with the three permissions in the table, everything else **None**. Copy it.
   - **Create restricted key** `astro-admin`, with **Products: Write** and **Prices: Write**. Copy it.
   - **Developers → Webhooks → Add endpoint:** the same address and the same four events as the test endpoint (step 1 above). Open it and copy its **Signing secret**. Live and test endpoints have different secrets: the test one won't work here.
2. **astro-api → Settings → Variables and secrets → Add:** `STRIPE_LIVE_SECRET_KEY` and `STRIPE_LIVE_WEBHOOK_SECRET`.
3. **astro-admin → Settings → Variables and secrets → Add:** `STRIPE_LIVE_PRICES_KEY`.
4. **Portal → Pricing → Live prices:** enter the four prices → **Save and sync to Stripe**; each row says **Synced**.
5. **Stripe mode → Switch to Live** → your code. You're emailed. To pause real sales at any time, **Switch to Test** (customers then see "paused"; readings already paid finish and refund in the mode they were paid in).

**Check afterwards:** signed in as staff, open **Ask** and pick each kind of reading. While anything is missing, the reading shows **Why it's paused** (only staff see it). **Live Stripe keys on astro-api** should have a ✓.

- **"Synced" in Pricing but ✗ on that row?** They're different keys: "Synced" only proves astro-admin's prices key. The ✗ means astro-api is missing `STRIPE_LIVE_SECRET_KEY` or `STRIPE_LIVE_WEBHOOK_SECRET`, or one has the wrong name or a test value.
- **`STRIPE_LIVE_PRICES_KEY` on astro-api by mistake?** Delete it there. astro-api never reads it, and it shouldn't hold a key it doesn't use. Don't rename it to `STRIPE_LIVE_SECRET_KEY` either: it can't take payments, so checkout would be refused.
- A key in the wrong mode (a live key in a test slot, or the other way round) is refused, and that mode stays off.
- Saving a secret takes effect straight away: just reload Ask.

**If a reading is refunded with "No AI service":** open **Portal → Orders and refunds**, find the order and press **failed AI tries** under its status. Each try shows the step, the company and why it failed (busy, no answer in time, out of credit, key refused, or a reply that wasn't usable). **Portal → AI settings** also marks the service with "Failed in a paid reading" until you test it again. Each step gets three tries: a fallback from a company the reading isn't using yet, or the same service again 20 seconds later when the failure may pass. With exactly three companies there's never a spare, so a fourth company (even a free Workers AI model) makes readings much sturdier.

**"Google refused the request because of the Cloudflare location it came from":** Gemini doesn't serve some places, such as Hong Kong, and Cloudflare sometimes handles Singapore traffic there. Both Workers are pinned to run in Singapore (`placement` in their `wrangler.jsonc`), next to the database, so this should be rare. A reading retries the same service 20 seconds later. If it keeps happening, tell Claude.

## 23. Readings by real readers

> **Why:** people can pay for a reading written by a real reader you trust, instead of the AI. They choose a reader (or "Any reader"), and either pick their own cards or let the reader pick them, from the sealed deck or the reader's own deck. They can ask one follow-up. Every payment ends with a delivered reading or a full refund. Readers see what they've earned in the app; you pay them yourself each month (bank transfer, PayNow) and mark it paid in the portal.

**Nothing to do before "merge".** This needs no new secrets, queues or scheduled jobs: it uses the `astro-readings` queue and the Stripe keys from §22. The database update runs by itself in astro-api's build (§20).

**After the merge**, in the browser (about 15 minutes, plus waiting for readers):

1. **Portal → Site settings → Business details** (owner): fill in all five (business name, UEN, business address, data protection officer, data protection email) → **Save**. Legal pages fill these in where they say `{business_name}` and so on, and the portal won't publish a legal page that uses a detail you've left empty.
2. **Portal → Team and roles** (owner or admin): offer the reader role to each person you trust (**Send offer** → your code). They get an email and the role starts once they accept and turn on an authenticator. To read yourself too, use **Add reader role** on your own row.
3. Each reader accepts the offer, agrees to the reader guidelines, and fills in their profile on **Desk → Profile** in the app. Their profile waits for you: **Portal → Readers → Approve** (owner). Until it's approved, nobody can choose them. Here you can also turn **Always check** on for a reader, so their replies are always checked with AI before they're sent.
4. **Portal → Pricing** (owner), under **Readings by a real reader**: enter the four reader prices (One card and Three pairs, in SGD and USD) on the **Test prices** tab → **Save and sync to Stripe** → your code. Each row should say **Synced**. Then, under **Real readers: selling, timing and share**, check the times (hours a chosen reader has to accept, hours a reader may hold a request, days to ask the follow-up) and the reader's share → **Save**.
5. Same section: turn **Reader readings on sale** on → **Save**. Ask now offers **A real reader** whenever at least one approved reader is taking requests.

**Check afterwards** (in test mode, so no money moves; your account needs a portal role to test-buy):

1. With a second account set up as a reader and taking requests: in the app, **Ask → A real reader**, choose that reader, pay with card **4242 4242 4242 4242** and pick your cards. The reader gets an email; on **Desk** they **Accept**, write and **Send reading**. You get an email, and the reading opens with **Ask one follow-up**.
2. Ask a second one and **Cancel and refund** while it's still waiting: it shows **Refunded** in **Portal → Orders and refunds**.
3. **Portal → Orders and refunds**: a waiting reader request has **Assign**, to hand it to a reader yourself.

**Each month:** **Portal → Earnings** shows what each reader earned (live mode only; test readings and your own readings earn nothing). After you've paid a reader outside Astro, **Mark paid** → an optional note (such as the transfer reference) → your code. They're emailed. Refunds after a payout are taken off their next one.

**Going live:** when §22's "Going live" is done, also enter the four reader prices on the **Live prices** tab → **Save and sync to Stripe**.

## 24. Own deck and sharing

> **Why:** people who draw with their own physical cards can log the draw in Astro (one card or three pairs, up to 20 a day). It goes in their Journal and Patterns, shows Astro's meanings and a place for notes for free, and doesn't use up the free daily draw. They can pay for an AI reading of those same cards, at the same price as any AI reading. Every finished reading also gets **Share this draw**: it makes an image of the cards on the person's phone (Story or Square), with the question and a line from the reading left off unless they tick them. Nothing is uploaded, and the image has no link back to their account.

**Nothing to do before "merge".** No new secrets, queues or scheduled jobs. The database update runs by itself in astro-api's build (§20).

**After the merge** (optional, 1 minute): **Portal → Pricing** (owner), under the selling settings: **Own-deck AI readings per person per day** is 10 to start with. Change it if you like → **Save**. It's separate from the daily limit for Ask.

**Check afterwards** (in test mode, so no money moves; your account needs a portal role to test-buy):

1. In the app, **Journal → Log a draw from my own deck** → **Three pairs**, choose the six cards, type a question → **Save to my Journal**. The draw opens with the cards, Astro's meanings and "Drawn from your own deck, so Astro can't check the shuffle". **Today** still offers today's free draw.
2. **Journal → Patterns** counts those cards.
3. On the draw, **Ask AI** → **Pay**, using card **4242 4242 4242 4242**. The reading opens, says "From your own deck", and has no shuffle check. **Portal → Orders and refunds** shows it as **AI · own deck**.
4. On your phone, open any finished reading → **Share this draw**. Try **Story** and **Square**, then share to a chat. The question isn't on the image until you tick **Include my question**.

## 25. Trust: your data and the promise

> **Why:** people ask tarot about health, love and money, and apps in this space often keep everything or add ads later. Astro now lets people delete one free reading (its cards, notes and check-in go; that day's free draw stays used), keeps a **Private reading** out of Patterns, their download and share images, and lets them **Download my data** as one file made on their phone. The app shows **The Astro promise**: the same four promises as the landing page, which also gets an "Our promise" link in its footer. The portal dashboard gets **Plan 5** totals. They are counts only: no person is recorded and nothing comes from outside analytics.

**Nothing to do before "merge".** No new secrets, queues or scheduled jobs. The database update runs by itself in astro-api's build (§20).

**Before launch** (with the lawyer): show the promise wording to the lawyer alongside the privacy notice. It lives in **Portal → Text → Landing → "V · The promise"**; change it there if needed → **Publish**. The app picks it up within a minute, and publishing rebuilds the landing page by itself (the deploy hook from §14e).

**Check afterwards:**

1. In the app, draw today's card → **Delete this reading** → **Delete**. Today now says "You deleted today's reading. Your next free draw is tomorrow."
2. Open another reading → turn on **Private reading**. The **Share this draw** button disappears.
3. **Account → Privacy → Download my data**. A file named astro-data-(today).json downloads. Tick **Include private readings** to include private ones.
4. **Account → The Astro promise** shows the four promises.
5. **Portal → Dashboard** shows the **Plan 5** row. Switch between **Today** and **Last 7 days**.

## 26. Better readings: challenges and reviews

> **Why:** under a ready AI reading, people can now ask for **Challenge this reading**: the strongest other way to read the same cards, written by AI and checked by two others like the reading itself. It's once per AI reading, never on a real reader's reading, and you choose whether it's **Free**, **Paid** or **Off**. People who get a reading from a real reader can leave a **review**: stars and, if you allow it, a short comment. Reviews are anonymous to everyone, the reader included, and a reader's stars show only from 3 reviews.

**Nothing to do before "merge".** No new secrets, queues or scheduled jobs. The database update runs by itself in astro-api's build (§20).

**After the merge** (optional):

1. **Portal → Pricing** (owner) → **Challenge this reading**. It starts as **Free**. To charge for it, choose **Paid** → **Save** (it asks for your code), then fill in a price for each spread and currency → **Save and sync to Stripe**. Do this in **Test prices** first, then **Live prices**. Stripe keeps about S$0.50 plus 3.4% of each payment, so a fee under S$2 (or US$2) loses much of its value. Until a price is synced, people see "Challenges are paused for today."
2. **Portal → Reviews** (owner, admin, moderator) lists every review, newest first. **Reported** shows the ones a reader has reported, with their reason. **Remove comment** hides a comment everywhere (the stars still count); **Restore comment** brings it back. **Show comments** at the top (owner and admin) turns comments off for everyone: new reviews become stars only and existing comments are hidden until you turn it back on. Who wrote a review is never shown, here or anywhere.

Failed paid challenges are refunded automatically. Free ones that couldn't be written can be asked again once, an hour later. Paid challenges appear in Stripe as their own product, "Astro challenge to a reading". The AI daily spending limit isn't counted yet, for challenges or readings; challenges pause only when no AI service is available.

**Check afterwards** (in test mode, so no money moves; your account needs a portal role to test-buy):

1. Buy an AI reading with card **4242 4242 4242 4242**. Under the reading, **See it another way** → **Challenge this reading**. "Writing another view…" shows, then **Another way to read these cards** appears below. The button is gone.
2. Set **Pricing → Challenge this reading** to **Paid** with test prices, buy another AI reading, then **Challenge this reading · S$…** → pay with the test card. You come back to the reading and the challenge is written. **Stripe (test mode) → Payments** shows a separate payment for it. Set it back to the mode you want.
3. Get a reading from a test reader (§23). Under it, **How was this reading?** → choose stars, add a few words → **Post review**. Try a comment with an email address first: it's refused.
4. **Portal → Reviews** shows the review. **Remove comment**, then **Restore comment**. **Portal → Audit log → Reviews** lists both.

## 27. Chinese (简体中文)

> **Why:** Astro can now be used in Simplified Chinese: every screen, email, card name and meaning, the AI readings and a full landing page at `astro.midnightpoetry.studio/zh/`. Each person picks **English / 中文** in Account, on Today or under the sign-in form. Someone new gets their browser's language when it is Simplified Chinese. The Terms, Privacy notice and reader guidelines stay in English, under a note in Chinese, until your lawyer approves a translation. The Chinese wording was drafted by Claude, so please have it read by a native speaker before you share the Chinese page.

**Nothing to do before "merge".** No new secrets, settings or Workers. The database update runs by itself in astro-api's build (§20).

**During the deploy (once): don't edit text in the portal until both builds have finished.** The update gives each line of wording a language. Until the portal's own build is live, saving a draft in **Text** or **Card library** shows an error. Wait until **Workers & Pages → astro-api** and **astro-admin → Deployments** both say **Success** (usually under 10 minutes after the merge), then refresh the portal. The landing page rebuilds by itself and gains `/zh/`.

**After the merge:**

1. **Read the Chinese.** **Portal → Text → 中文** shows every line in Chinese with the English above it. To fix a line you saw in the app, paste a few of its words (Chinese or English) into **Find a line**. If the line is on another tab, the results say which. Change it → **Save draft** → **Preview in the app** (opens the app in Chinese) → **Publish**. English and Chinese have their own drafts, history and **Restore**, so publishing one never changes the other. **Card library → 中文** works the same way for card names and meanings; **Find a card or a line** searches both languages.
2. **Landing page in Chinese:** **Text → Landing page → 中文**, then publish. It rebuilds the landing page, like publishing English (one publish every 2 minutes, for either language).
3. **Readers** choose the languages they read in under **Desk → Profile → Languages you read in**. Ask shows it on their card ("Reads in: English · 中文"). It's saved straight away, without your approval.
4. **Users** shows each person's language.

**Check afterwards:**

1. Open `astro.midnightpoetry.studio/zh/`. The page is in Chinese, and **English** in the top bar goes back to `/`. **抽今日之牌** opens the app in Chinese.
2. In the app, **Account → Language → 中文**. Every screen, date and card name changes at once. Draw today's card: the meaning is in Chinese. **Terms** shows the English text under the Chinese note.
3. Ask for a password reset from a Chinese account: the email is in Chinese.
4. In test mode, buy an AI reading while in Chinese (§22). It is written in Chinese, and **Challenge this reading** is too.
5. **Workers Free check**, a day later: **Cloudflare → astro-admin → Observability**. Opening **Text → App → 中文** should stay under 10 ms of CPU, like the English tab (it carries about 10% more text). If it regularly doesn't, tell Claude: the tab can load one group of lines at a time instead.

## 28. Seasonal spreads

> **Why:** Four free spreads open for a few days around Lunar New Year (four cards, one per season of the year ahead), Mid-Autumn, New Year's Eve and each person's birthday (three cards each). Accounts draw each one once per season, in their own time zone, from a sealed deck of 78 like the daily card. It's saved in the Journal and can be shared, checked with **Verify this shuffle** and read by AI for the Three pairs price. Guests see the card with **Create a free account to draw it**. People add their birthday (month and day) in **Account → Preferences** and can change it once every 300 days.

**Nothing to do before "merge".** No new secrets or Workers. The database update runs by itself in astro-api's build (§20). All four spreads are on by default.

**After the merge (optional):** **Portal → Site settings → Seasonal spreads** lists each spread with the dates it next opens, and a switch. Turning one off hides it at once; **Save changes** records it in the Audit log. Readings already drawn stay in Journals. The first to open is New Year's Eve, on **26 Dec**.

**Check afterwards:**

1. In the app, **Account → Preferences → Birthday**: choose today's month and day → **Save birthday**. **Today** shows **Birthday spread** above Today's card.
2. **Draw this spread** → choose 3 cards → **Turn the cards**. Each card shows its place, a line for that place and its meaning. **Verify this shuffle** says **Matches ✓**.
3. Back on **Today**, the card now says **See your spread**. The **Journal** lists it as **Birthday spread**.
4. In test mode (§22), **Ask AI · …** on the spread: the price is the Three pairs price, and the reading talks about each place.
5. **Delete this reading** on the spread: it goes, and Today doesn't offer it again this year.
6. On **26 Dec**, Today shows **New Year's Eve spread** until 7 Jan. **Workers Free check** a day later: **Cloudflare → astro-api → Observability**: `/api/today` should stay under 10 ms of CPU, as before.

**Dates:** Lunar New Year and Mid-Autumn come from a table checked to 2035. Before 2035, ask Claude to add the next years.

## 29. Landing v3 and search engines

> **Why:** The landing page now shows what Astro does differently (the six market gaps), your own deck and sharing, seasonal spreads and a Questions chapter, in English and Chinese. Search engines get `/robots.txt`, `/sitemap.xml` (both pages, each naming the other language), structured data and a share image for link previews. After each landing deploy, an IndexNow ping tells Bing about the change; Yahoo's web results come from Bing's index, so Bing covers Yahoo too. Google doesn't take IndexNow; it reads the sitemap.

**Nothing to do before "merge".** No secrets, no database update. Every new line is in **Portal → Text → Landing** (English and 中文) under the new groups **II · Why Astro**, **V · Your deck**, **VII · Seasons** and **X · Questions**. Chapter numbers are now added by the page itself: if you had edited a chapter label, your wording stays and its old number is replaced. If you set **Challenge this reading** to **Off** in Pricing, also edit **II · Why Astro → 2: Astro's answer** and **IX · Go deeper → AI: text**, which mention it.

**After the merge, once (about 15 minutes, all in the browser):**

1. **Google Search Console** at **search.google.com/search-console** → **Add property** → **Domain** → `midnightpoetry.studio` → **Continue**. It shows a TXT record. If it offers to verify through Cloudflare, accept and sign in to Cloudflare. Otherwise, at **dash.cloudflare.com → midnightpoetry.studio → DNS → Records → Add record**: Type `TXT`, Name `@`, Content the `google-site-verification=…` text → **Save**, then back in Search Console → **Verify** (it can take a few minutes). One domain property covers the landing page and every subdomain.
2. In Search Console → **Sitemaps** → enter `https://astro.midnightpoetry.studio/sitemap.xml` → **Submit**. Then **URL inspection** → `https://astro.midnightpoetry.studio/` → **Request indexing**; do the same for `https://astro.midnightpoetry.studio/zh/`.
3. **Bing Webmaster Tools** at **bing.com/webmasters** → sign in → **Import from Google Search Console** → allow → tick `midnightpoetry.studio` → **Import**. This verifies the site and brings the sitemap across. (If you'd rather not link the two: **Add your site manually** → `https://astro.midnightpoetry.studio/` → **DNS verification** → add the CNAME it shows in Cloudflare DNS the same way as above.)
4. **Yahoo:** nothing to do. Yahoo has no webmaster tool of its own; its web results come from Bing, and Bing Webmaster Tools shows the clicks from both.

**Check afterwards:**

1. Open `https://astro.midnightpoetry.studio/robots.txt` and `/sitemap.xml`: robots.txt says `Allow: /` and names the sitemap; the sitemap lists `/` and `/zh/`.
2. Paste `https://astro.midnightpoetry.studio/` into a chat (WhatsApp, Telegram) or **linkedin.com/post-inspector**: the preview shows the night-sky card image and "Astro | Free daily tarot, read slowly". `/zh/` shows the Chinese image.
3. **validator.schema.org** → **Fetch URL** → the landing page: Organization, WebSite, WebApplication and FAQPage, with no errors. (Google shows FAQ answers as rich results only for a few kinds of site, so don't expect drop-downs under the result; the questions still help search engines and AI answers understand the page.)
4. **Workers & Pages → astro-landing → Deployments → the latest → View build log**: near the end, `indexnow: told search engines about 2 pages (200)` or `(202)`. A warning there never fails the deploy. A few days later **Bing Webmaster Tools → IndexNow** lists the pings.
5. Search results take days to weeks to appear. **Search Console → Pages** shows when both pages are indexed.

**Share image:** `apps/landing/public/og/en.png` and `zh.png` aren't built from portal wording. If the headline changes for good, ask Claude to run `apps/landing/scripts/og-image.py` again.

## 30. Default Terms, Privacy notice and Reader guidelines

> **Why:** Until now the three legal pages showed a one-line placeholder until you published your own. They now show full drafts written for how Astro works today (accounts, paid and AI readings, challenges, reviews, own-deck draws, sharing, deleting and downloading data, Chinese, seasonal spreads and birthdays). They are drafts, not legal advice: have a Singapore lawyer review them before launch and before Stripe goes live.

**Before "merge":** fill in **Portal → Site settings → Business details** (business name, UEN, address, data protection officer and email) and **Support email** in Site settings. The pages show them wherever they say `{business_name}` and so on; anything empty shows "[not set]". The pages say "Effective 01 Dec 2026" until you publish your own version.

**After the lawyer's review:** **Portal → Text → Legal**, open each page (it starts from the new draft), make the lawyer's changes → **Save draft** → **Preview** → **Publish**. Publishing waits until every business detail the page uses is filled in, and says which are missing. Publishing new **Reader guidelines** asks every reader to accept them again.

**Check afterwards:** open `astroapp.midnightpoetry.studio/terms` and `/privacy`: the full pages show, with your business details and no "[not set]".

## 31. Your Medieval Feathers deck (logging draws)

> **Why:** You and readers can now log draws from a physical Medieval Feathers Tarot as well as from Astro's deck. It's a Marseille-style deck of 80: Astro's 78 plus two extra trumps, **La Foundre** and **Le Consultant**. Each card shows its printed number and French title above Astro's name, with a small feather mark, and reads with Astro's own meanings (the two extras have new Astro meanings). Nothing from the deck's artwork or guidebook is used, so no licence is needed.

**Nothing to do before "merge".** No new secrets or Workers. The database update (three new columns, which take a moment) runs by itself in astro-api's build (§20).

**After the merge (about 20 minutes, all in the browser):**

1. **Portal → Text → App → Medieval Feathers deck**: the titles of 79 cards (XIII has no title, as on Marseille cards). Compare each with your printed cards, since this edition's spellings can differ, as "Foundre" does. Fix any → **Save draft** → **Preview** → **Publish**. Switch the language to **中文** and make the same changes: titles stay in French in both languages, because that's what's printed on the cards.
2. **Portal → Card library → Meanings → Majors**: **La Foundre** and **Le Consultant** are at the end. Read them in English and 中文; edit and publish if you like. Once §32 is merged, they're under **Card library → Astro Marseille** instead.

Numbers aren't editable: they follow the Marseille order (Justice VIII, Strength XI, Le Mat and the extras unnumbered; pips I to X, courts unnumbered).

**Check afterwards:**

1. In the app, **Log a draw** → **Deck: Medieval Feathers** → **Three pairs** → under Past, **Choose the Major** → search `foundre` → **La Foundre** → fill the rest → **Save to my Journal**. The reading shows the deck's numbers and titles, Astro's names underneath, the feather mark and **Your Medieval Feathers deck**.
2. **Journal** lists it with **· Your Medieval Feathers deck**. **Patterns → All time** says **Includes 1 draw from Medieval Feathers.**
3. **Log a draw** again: the Deck row starts on **Medieval Feathers**. Choose La Foundre, then switch to **Astro deck**: only La Foundre clears, with a note.
4. In test mode (§22), **Ask AI** on that draw: the reading names each card, and the price is unchanged.
5. As a reader: on a request where you pick, **My own deck** → **Deck: Medieval Feathers** → use the cards. The person's reading says "*Name* drew these from their Medieval Feathers deck." **Record a reading** has the same Deck row, and **Download CSV** has a Deck column.

**Workers Free:** the only new request is one small read when a log form opens.

## 32. Astro Marseille (choosable deck)

> **Why:** People can now choose a second deck for their own draws: **Astro Marseille**, 80 cards in Marseille order (Astro's 78 plus La Foundre and Le Consultant), drawn as fine line art with the Marseille number and title above Astro's name. It has its own meanings in English and 中文. It stays hidden until you switch it on.

**Nothing to do before "merge".** No new secrets or Workers. The database update (migration 0023) runs by itself in astro-api's build (§20).

**After the merge (about 15 minutes, all in the browser):**

1. **Portal → Card library → Astro Marseille** (the deck switch above the list): read the meanings in English and 中文. Most were lengthened to Astro's house length from your draft, with your text kept at the start of each paragraph. Four summaries changed to fit the limits: Four, Six and Knight of Pentacles (both languages), and Four of Swords in 中文. Le Consultant's paragraphs are your Part A text with one sentence reworded: "what others will do or what will happen to you" now reads "what others might do or what comes to you next" (the same in 中文). Edit and publish anything you like.
   - **If you edited La Foundre or Le Consultant under the Astro deck (§31 step 2), make the same edits here.** Medieval Feathers logs now read the Astro Marseille meanings, so those earlier edits no longer show. The Astro list no longer shows the two extras.
2. Wait until **Workers & Pages → astro-api → Deployments** says **Success**. Then **Portal → Site settings → Astro Marseille**: turn **Offer Astro Marseille** on. A preview of three cards shows. **Save changes**.
3. In the app, **Account → Your deck**: choose **Astro Marseille**.

Turning the switch off puts everyone back on the Astro deck from their next draw. Past readings keep their cards and art, and each person's choice is kept for when it's back on.

**Check afterwards:**

1. Account says **Your deck** with both decks listed. After choosing, it says **Saved. From your next draw: Astro Marseille.**
2. The deck change counts from your next draw. If you haven't drawn today's card yet, **Today** shows the **Astro Marseille** tag and **Change deck**: draw it now. It shows the line art, the Marseille number and title, Astro's name and the Marseille meaning. If you already drew today's card, it stays on the Astro deck it was drawn from, with no tag. That's expected: check Today again tomorrow, and use **Three pairs** now (check 3) if you haven't drawn it today.
3. Try **Three pairs**: the first step says **Trumps · 24 cards**.
4. Open **Verify** on that reading: the tag says **Astro Marseille · 80 cards**.
5. In **Log a draw**, a Medieval Feathers draw now reads the Marseille meanings.
6. Switch the Site settings switch off: Account no longer offers the choice, and the next draw is from the Astro deck. Then switch it back on and **Save changes**.

**Workers Free:** no new Worker requests. Two small static files load only where they're needed:
- The line art (about 7 KB compressed): for Astro Marseille readings, and for the sample card on Account while the switch is on.
- The Marseille meanings (about 44 KB compressed in English; the Chinese file instead when the page is in 中文): for Astro Marseille and Medieval Feathers readings.

When a signed-in person starts a draw, the server makes one extra database read, at the same time as its others. All of this is within Workers Free. Check once: **Cloudflare → Workers & Pages → astro-api → Observability**, and look at `/api/draw/start` after a few draws. CPU time should stay under 10 ms (measured about 1.4 ms median locally).

## Release safety

- GitHub holds no deploy or database passwords. Its only job is running tests on pull requests.
- Cloudflare and Neon passwords live only in Cloudflare (build secrets, Worker secrets, Hyperdrive).
- Builds install only the exact package versions in the lock file. Dependabot proposes updates weekly as pull requests.
- Workers answer only on their real addresses (no `workers.dev` or preview addresses).
- Non-production branch builds stay off for any Worker whose build holds the migrator password.
- Development shortcuts (fake email, Turnstile off, leaked-password check off) are refused by the app on its real address.
- Passwords are stored as bcrypt (strength 12) over a SHA-256 of the password, computed inside the database. The password travels only over encrypted connections (Neon's HTTPS endpoint from `astro-api`; Hyperdrive from the portal and `astro-app`).
- Error logs record only the kind of error, never a failed query's values (password digests, hashes, tokens, emails).
- Deck orders, orientations and salts never leave the server until a reading is complete; tests check for leaks.
- Only astro-api's build updates the database. When a release changes it, the portal and app may show errors for a few minutes, until that build finishes (Workers & Pages → astro-api → Deployments says Success). Refresh after that.
- Developer setup and commands are in `docs/DEVELOPMENT.md`; they aren't needed to deploy.
- To do: pin GitHub Actions to exact commit SHAs.

## 33. Card holds and the AI safety stop

> **Why:** a refund costs you Stripe's fee, which Stripe doesn't return. Now a paid reading's card is only **held** at checkout and **charged once the reading is delivered**. A reading that fails first lets the hold go: no refund, and the person is told they weren't charged. And AI sales stop by themselves before a reading would fail.

**Before "merge"** (in the browser, about 5 minutes):

1. **Stripe → Developers → API keys**, in **Test mode**: open the `astro-api` restricted key → **Edit** → set **Payment Intents** to **Write** → **Save**. The key stays the same, so nothing changes in Cloudflare.
2. Switch Stripe to **Live mode** and do the same for the live `astro-api` key, if you've made one.
3. Tell Claude it's done, then say **"merge"**. The database update runs by itself in astro-api's build (§20).

Without step 1 and 2, the app can't charge a delivered reading (it logs "charge failed" and the person keeps the reading), so don't skip them.

**How it works:**

- **Checkout:** cards only (that's what can be held), including Apple Pay and Google Pay. The hold shows on the person's statement as pending.
- **AI readings** are charged the moment they're ready. **Reader readings** are charged within 5 minutes of delivery. Any reading still open after 6 days is charged then, because a card hold lasts about 7 days. A failure after that is a normal refund.
- **A failure before the charge** lets the hold go. **Orders and refunds** shows "Not charged: hold let go", and the person gets a "you weren't charged" email. Refunds of delivered readings, and problem reports, are normal refunds as before.
- **AI safety stop:**
  - A service that fails inside a paid reading is skipped until it passes a test.
  - With exactly 3 companies, one failure pauses AI sales.
  - The app retests paused services every 15 minutes and resumes sales once they pass.
  - Two AI refunds within 6 hours pause AI sales, and you're emailed. Sales resume once every AI service passes a test, either automatically or by testing them in **AI settings**.
  - Staff see the reason in the **Why it's paused** box on Ask.

Paid challenges (§26) still charge at checkout, as before.

## 34. The daily AI spending cap

> **Why:** the cap in **Portal → AI settings → Limits** was saved but not enforced. Now every AI call's cost is counted, and AI readings and paid challenges stop selling once the day's total reaches the cap.

**After merging** (in the browser):

1. Wait for the astro-api and astro-admin builds to say **Success**. The database update runs by itself (§20).
2. **Portal → AI settings**: for each service, open **Edit** and enter **Price in** and **Price out** in US dollars per million tokens, from the company's price page (for example a model at "$0.15 / $0.60 per 1M tokens" is 0.15 and 0.60). Leave 0 for free tiers such as Workers AI's daily allowance or Gemini's free quota. Saving asks for your code.
3. Check **Limits → Daily spending cap**. **Spent today (UTC)** shows the running total.

**How it works:**

- **What's counted:** every AI call the app makes, from the tokens the company reports (or an estimate from the text's length when it reports none), times that service's prices. That includes readings, checks, challenges, reader-reply screening and tests. Days are UTC days, as on the dashboard.
- **At the cap:** AI readings and paid challenges stop selling. Readings already paid for still finish, so the day can end slightly over the cap.
  - You get one email that day, and staff see "Today's AI spend under the cap" in **Why it's paused** on Ask.
  - Sales resume at midnight UTC (8 am in Singapore), or as soon as you raise the cap.
- **No prices entered:** nothing is counted for that service, so the cap can't protect you from it. Enter real prices for every paid service.

## 35. "Who reads it?" on Log a draw (AI reads your own-deck draw)

> **Why:** you asked where the option is for AI to read a draw logged from your own deck. It was only on the saved draw, and only once AI readings were on sale, so nobody could find it. Now **Log a draw** asks **Who reads it?**: **Read it myself** (free, as before) or **AI reading** at the usual AI reading price. The question is optional: with none, the AI gives a **General reading** of the whole spread. Design: docs/spec/2026-12-07-ai-reads-your-log-design.md.

**Nothing to do before "merge".** No new secrets, settings or Workers. The database update (migration 0025, which lets a paid reading's question be empty) runs by itself in astro-api's build (§20).

**After the merge** (in the browser):

1. Wait until **Workers & Pages → astro-api → Deployments** says **Success**.
2. Optional: read the new lines in **Portal → Text → App** (English and 中文). Search **Find a line** for "Who reads it", "General reading" or "Save and pay".

**Check afterwards:**

1. **Journal → Log a draw from my own deck**: **Who reads it?** shows two choices.
   - Until AI readings are on sale for you (§22: prices, **AI readings** on, three tested services per role, and in Test mode only staff can buy), **AI reading** is greyed out and says **Coming soon**. That's expected.
   - Once on sale, it shows the price for the chosen spread.
2. With AI on sale, choose **AI reading**, leave the question blank and press **Save and pay**. In Stripe test mode, pay with the test card. The reading opens titled **General reading**, and the Journal row says **Own deck · AI reading**.
3. Log another draw with AI chosen, then leave Stripe without paying: you land back on the saved draw, which still offers **Ask AI to read these cards**.

**Workers Free:** opening **Log a draw** makes one extra request (`/api/own/options`, the same work as the saved draw's AI box already does). Nothing else changes.

## 37. Guidance cards, Part A (an Astro Oracle card beside the tarot)

> **Why:** People with an account can add one **guidance card** from **Astro Oracle**, Astro's own 52-card oracle deck, to their daily card, Three pairs and seasonal spreads. They choose **Theme** (drawn first), **Advice** (drawn last) or **None** on Today. A logged draw can carry an Astro Oracle card or a card from the person's own oracle deck, typed in their own words. Readers can switch on **I read oracle cards** on their Desk (used by paid readings in Part B). Everything stays hidden until you switch it on.

**Nothing to do before "merge".** No new secrets or Workers. The database update (migration 0026) runs by itself in astro-api's build (§20).

**After the merge (about 20 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. **Portal → Card library → Astro Oracle** (the deck switch above the list): read the 52 cards by set (Suns, Moons, Stars, Orbits), in English and 中文. Each card has its keywords, its message, a line for when it's the theme and a line for when it's the advice. Keywords must stay exactly three, separated by commas (or 、). Edit and **Publish** anything you like.
3. **Portal → Site settings → Guidance cards**: turn **Offer guidance cards** on. A preview of four cards shows. **Save changes**.

Turning the switch off stops new guidance cards from the next draw. Readings already started keep theirs, and a card from someone's own oracle deck can still be noted on a log.

**Check afterwards (in the app, signed in):**

1. **Today** shows **Guidance card** with **Theme · Advice · None** above the draws. "What's this?" opens the explainer. Your choice is kept when you reload.
2. Choose **Theme**, then **Draw today's card**: the guidance card's fan of 52 comes first, then today's card. The reading shows **Theme · Guidance card** above the meaning; **Read the full message** opens it.
3. On another day (or with **Three pairs**), choose **Advice**: the guidance card comes after the tarot and shows below the meaning. If you leave before drawing it, the reading says **Your guidance card is waiting.**
4. **Verify** on that reading shows a second seal, **Guidance card · Astro Oracle · 52 cards**.
5. **Journal** shows a small gold chip on the entry; **Patterns** shows **Guidance cards** once you have one.
6. **Log a draw**: the **Guidance card** row offers **None · Astro Oracle · My oracle deck**. With **My oracle deck**, type a card name (and optionally its deck and message): the saved draw shows your words exactly.
7. As a reader: **Desk → Profile → I read oracle cards** saves on each tap. The portal's **Readers** page shows **Reads oracle cards** for that reader.

**Workers Free:** no new Worker requests. A draw with a guidance card shuffles 52 more cards inside the same database call (measured 1.1 ms median CPU locally, the same as a draw without one). The oracle faces and meanings are small static files (about 15 KB compressed in all) that load only on readings that have a guidance card.


## 38. Guidance cards, Part B (on paid readings)

> **Why:** With **Offer guidance cards** on (§37), Ask gets an **Add a guidance card** row at no extra cost. AI readings choose **Theme** or **Advice** and the AI reads the card with the tarot. A real reader reading can have one only when the person chooses a reader who reads oracle cards; that reader decides Theme or Advice on their Desk before sending. "Any reader" and tarot-only readers read tarot only.

**Nothing to do before "merge".** No new secrets, settings or Workers. The database update (migration 0027: one column on guidance cards and one new refund reason) runs by itself in astro-api's build (§20). Merge Part A (§37) first.

**After the merge (about 15 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. Nothing else to switch on: the §37 switch covers paid readings too. To keep guidance cards off paid readings, leave it off.
3. Ask each reader who reads oracle cards to turn on **Desk → Profile → I read oracle cards**. The portal's **Readers** page shows who has.

**Check afterwards (in the app, signed in; use test mode in Stripe if you like):**

1. **Ask → AI reading:** under the spread, **Add a guidance card** is off the first time. Turn it on and choose **Advice · drawn last**. Pay, pick your cards: the guidance card's fan comes after the tarot, and the reading shows **Advice · Guidance card** after the cards. Next time Ask remembers the choice.
2. **Ask → A real reader:** **Any reader** and readers without the tag say they read tarot only. A reader tagged **Reads oracle cards** lets you add it, with no Theme/Advice choice. With **My reader picks**, after paying you land on **Draw your guidance card**; the request goes to the reader only once it's turned (or Astro draws it for you after 24 hours and says so).
3. **As that reader, Desk → the request:** the card sits beside the tarot with **Read it as: Theme · Advice**. **Send reading** stays off until you choose. After delivery the person sees the role you chose; it can't change.
4. **Portal → Orders → Assign** on a reading with a guidance card: readers who don't read oracle cards are greyed out ("reads tarot only").

If a reader turns **I read oracle cards** off between someone's checkout and their payment, that payment is let go at once (shown in Orders as **Reader stopped reading oracle cards**) and the person is told why. Requests a reader already holds or was offered stay with them.

**Workers Free:** no new Worker requests. Checkout with a guidance card does one 52-card shuffle (well under 1 ms CPU); the AI steps read one more small row. Queue messages per reading are unchanged.
## 39. Telegram readings through Metadosi (step 1: free readings)

> **Why:** you want people to get Astro readings in Metadosi's Telegram bots. Metadosi shows the chat; Astro still shuffles, reveals and holds the meanings. This step adds Astro's side only: a private entrypoint, `TarotPartner`, that Metadosi's Worker reaches through a Cloudflare service binding. It has no address on the internet. Design: docs/spec/2026-12-09-telegram-partner-design.md.

**Nothing changes for anyone until you turn it on.** **Telegram readings** is off by default.

**Before "merge":**

1. Make a key: run `openssl rand -hex 32` on your computer, or use any password manager's 64-character hex generator. Keep it for step 2 of Metadosi's guide too.
2. **Workers & Pages → astro-api → Settings → Variables and Secrets → Add → Secret**: name `PARTNER_METADOSI_KEY`, value the key. Without it every Telegram call is refused.

The database update (migration 0028: a `partner_subject` on draws and the `start_partner_draw` function) runs by itself in astro-api's build (§20). The new rate limit `PARTNER_CALLS` (600 calls a minute) comes with the deploy.

**After the merge**, when Metadosi's side is deployed: **Portal → Settings → Telegram readings → Allow Telegram readings**, then Save and enter your authenticator code. Turning it off stops new readings straight away, with no code needed.

**What Astro keeps:** a random id per person per bot (never a Telegram id, name or phone) and their free readings, deleted after 30 days. Metadosi's "Delete my sign-up" also deletes them here. The Portal dashboard counts these draws with guest draws.

### 39b. Card pictures in Telegram

Telegram shows each drawn card as a picture, the same face the app draws. The pictures are files in `apps/web/public/cards/<deck>/<card id>[-r].jpg` (`-r`: reversed), served by `astro-api` at `APP_URL/cards/…`; readings sent to Metadosi carry each card's address. Nothing to set up: they ship with the next `astro-api` deploy.

If cards ever look different in the app (new art, a new title, a new card), render them again and commit the files: `pnpm --filter @astro/web render:cards`. It needs Chromium (`pnpm exec playwright install chromium`, once). Titles use the default English wording, not your copy overrides. `apps/api/test/partner.db.test.ts` fails if any card is missing a picture.


## 40. Zi Wei Dou Shu, Part B (the Chart tab)

> **Why:** A new **Chart** tab for people who'd rather not read tarot. Anyone enters their date, time and place of birth and gets a free **monthly reading** worked out on their own phone (nothing is sent for guests). With an account, the chart is saved and shows all twelve palaces. Birth details are encrypted with a new secret key that only astro-api has; the portal can't read them. Everything stays hidden until you switch it on.

**Before "merge" (about 5 minutes, all in the browser):**

1. In your password manager, generate a value of **exactly 64 characters, numbers only** and save it as "Astro · Zi Wei data key". Use a new value, not the AI key's. Treat it like `BETTER_AUTH_SECRET`: if it's lost or changed, saved charts can't be opened and people have to enter their birth details again.
2. **dash.cloudflare.com → Workers & Pages → astro-api → Settings → Variables and Secrets → Add**: type **Secret**, name `ZIWEI_DATA_KEY`, value the 64 digits. **Deploy**.

(Merging first is safe too: without the key the Chart tab simply stays hidden.)

**After the merge (about 10 minutes):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments. The database update (migration 0029: one new table, `ziwei_profile`) runs by itself in astro-api's build (§20).
2. **Portal → Site settings → Zi Wei Dou Shu**: turn **Show the Chart tab** on. **Save changes**. The tab appears within a minute.

Turning it off hides the tab again. Saved charts stay, and people can still delete theirs.

**Check afterwards:**

1. **Signed out, on a phone:** the tabs read **Today · Chart · Ask · Journal · Account**. **Chart**: enter 16 Aug 1992, 14:30, Singapore, Female. Under the time it says **Corrected to solar time for Singapore: 13:21, the 未 Wei (13:00–15:00) hour.** **Show my month**: in Dec 2026 it reads **Your month: Career**, with Focus, Help and Watch, and **Worked out on this device**. (Optional: in Chrome, **⋮ → More tools → Developer tools → Network** shows no request carrying the birth details.)
2. **I don't know my birth time** explains why there's no chart and points to tarot instead.
3. **Signed in → Chart:** the same details → **Build my chart**: the square of twelve palaces, Life palace in 丑 with 天相, markers for **Decade**, **Year** and **Month**. Tap a palace for its meaning. **EN / 中文** switches only the chart's words.
4. **Change birth details** works for a day after the first save; after that it says when you can next change them (30 days). **Delete my chart** removes the details and chart; the 30-day limit still holds.
5. **Account → Download my data**: the file has a `ziwei` part with your birth details and chart.
6. **Desktop:** the side menu no longer lists Patterns (it's in **Journal**, at the top); the chart sits on the left with the palace in words on the right.

**Workers Free:** charts are worked out in the browser, never by a Worker. Saving checks the chart's shape and encrypts it (well under 1 ms CPU). The session read stays one database request per minute per Worker (the switch is read with the maintenance flag). The Chart screen's code is about 226 KB compressed and loads only when someone opens the tab.

## 41. Numbers, Part A (the Numbers tab, free number of the day)

> **Why:** A new **Numbers** tab, separate from the tarot reading: a person enters their date of birth once and gets a free **number of the day** from numerology and feng shui. Every number has the same chance in any draw, and every Numbers screen says so. The details are encrypted with a new secret key that only astro-api has; the portal can't read them. A second secret makes each person's numbers their own. Everything stays hidden until you switch it on. On phones, **Account** moves from the tab bar to a round button at the top right (spec 2026-12-09-numbers §2).

**Before "merge" (about 5 minutes, all in the browser):**

1. In your password manager, generate a value of **exactly 64 characters, numbers only** and save it as "Astro · Numbers data key". Use a new value, not the AI or Zi Wei key. If it's lost or changed, saved details can't be opened and people have to enter them again.
2. Generate a second value of **48 letters and numbers** and save it as "Astro · Numbers seed key". Keep it forever: changing it changes everyone's numbers.
3. **dash.cloudflare.com → Workers & Pages → astro-api → Settings → Variables and Secrets → Add**: type **Secret**, name `NUMBERS_DATA_KEY`, value the 64 digits. **Add** again: type **Secret**, name `NUMBERS_SEED_KEY`, value the 48 characters. **Deploy**.

(Merging first is safe too: without both keys the Numbers tab simply stays hidden.)

**After the merge (about 10 minutes):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments. The database update (migration 0030: one new table, `numbers_profile`) runs by itself in astro-api's build (§20).
2. **Before switching on:** the lawyer's review of the Numbers wording (Portal → Text → App → Numbers, and the privacy notice's new "Numbers details" line) is still open. Switch on for yourself to check, then off again until it's done.
3. **Portal → Site settings → Numbers**: turn **Show the Numbers tab** on. **Save changes**. The tab appears within a minute.

Turning it off hides the tab again. Saved details stay, and people can still turn theirs off.

**Check afterwards:**

1. **Signed in, on a phone:** the tabs read **Today · Chart · Numbers · Ask · Journal** (Chart only if Zi Wei is on), and **Account** is the round button at the top right. **Today** shows only the tarot.
2. **Numbers**: enter 14 May 1990, **Male**, leave the name empty, tick **I understand…**, **Show my numbers**. You see **Number of the day** with its **Personal Day** and one line, a locked list under **With a Daily pass**, **About these numbers** (with the helpline) and, at the bottom, **For reflection and entertainment. These numbers don't change the outcome of any lottery or draw.** On 9 Dec 2026 the number of the day for these details is **5** (Personal Day 5); on any day, its digits add up to the Personal Day shown.
3. Type a name with letters A–Z: the line under it says only the number is saved. A name in Chinese characters says it doesn't add one.
4. **Edit details** works for a day after the first save; after that it says when you can next change them (30 days). **Turn Numbers off** deletes the details; the 30-day limit still holds.
5. **Account → Download my data**: the file has a `numbers` part with your details.
6. **Signed out → Numbers:** a sign-up button, About these numbers and the fixed line; nothing is worked out.
7. **Desktop:** the side menu lists **Numbers** (and still **Account**).

**Workers Free:** the free view opens the details and works out only the number of the day (about 1.5 ms in the CPU check, 3 ms on a first call); nothing is stored yet. The session read stays one database request per minute per Worker (the switch is read with the maintenance flag). Part B adds the Daily pass, the top 5 lists and their history (§43).

## 42. Telegram readings through Metadosi (step 3: paid AI insight)

> **Why:** after a free reading in Metadosi's Telegram bot, a person can buy an AI insight with Telegram Stars. Metadosi takes the payment; Astro writes the insight with its usual writer and two checkers. Every order ends in a checked insight or a full refund of the Stars. Design: docs/spec/2026-12-10-telegram-insight-design.md.

**Merge order:** Metadosi's matching pull request first (it adds the `AstroEvents` entrypoint), then this one. `astro-api` now has a service binding `METADOSI` to it, and Cloudflare refuses to deploy a binding to an entrypoint that doesn't exist yet.

Nothing else to set up: the database update (migration 0031) runs with the deploy, and it uses the same `PARTNER_METADOSI_KEY` as §39. Insights need paid readings set up (§21 onwards); without them Metadosi shows them as unavailable.

**What changes for you:**

- **Portal → Orders** lists Telegram orders as "Telegram (Metadosi)", priced in ⭐. **Refund** works on them too: Astro marks the order refunded and Metadosi returns the Stars.
- They count towards the AI safety stop and the daily AI spending cap, like any AI reading.
- Astro never gets the person's Telegram details: only Metadosi's random id. Their question is kept like an app question; "Forget my readings" in the bot removes it and the insight, keeping only the payment record.

## 43. Numbers, Part B1 (the Daily pass, top 5 lists and reasons)

> **Why:** The **Daily pass** goes on sale: 14 or 30 days, one payment, no renewal. With one, the Numbers tab shows the person's **top 5 four-digit numbers**, **top 5 sets of 6 + an extra number**, **why** each one scored, their core numbers and the **week ahead**. The pass is checked on the server on every request. It's sold only while Numbers is switched on; from Zi Wei Part C the same pass also opens the Zi Wei daily insight (spec 2026-12-09-numbers, Part B plan).

**Before "merge":** nothing. The Stripe webhook already receives the four events the pass needs (§22).

**After the merge (about 10 minutes):**

1. Wait until **astro-api** and **astro-admin** both show **Success**. The database update (migration 0032: one new table, `daily_pass`, and the Daily pass rows allowed in `price`) runs by itself in astro-api's build.
2. **Portal → Pricing**: a new **Daily pass** table sits at the bottom. With **Test** selected, enter the **14 days** and **30 days** prices in SGD and USD, **Save and sync to Stripe**, enter your code. Each row should say **Synced**. Do the same under **Live** when you're ready to sell.
3. While Stripe is in **Test** mode only staff can buy, with Stripe's test cards (4242 4242 4242 4242).

**Refunds:** there's no refund button in the app yet. To refund a pass, open the payment in **Stripe → Payments**, choose **Refund** and refund the **full amount**: the pass ends as soon as Stripe confirms. A partial refund leaves the pass running.

**Check afterwards (test mode, signed in as yourself, Numbers switched on):**

1. **Numbers**: under your number of the day, the Daily pass box shows **14 days / 30 days** with your prices and **Continue to payment**, and the line that a pass doesn't make any number more likely.
2. Pay with the test card. You come back to **Your top 5 today** with **Daily pass · 30 days left** (or 14). Both formats show 5 rows with a resonance bar; tap one for **Why this number**: points per digit, the whole-number bonus (4-digit), feng shui today and the near misses.
3. The fixed line **For reflection and entertainment…** is still at the bottom of every view.
4. **Account → Download my data**: the file has a `passes` part (no Stripe ids).
5. Refund that test payment in full in Stripe: reload Numbers and the free view is back.

**Workers Free:** one person's full day is about 3 ms of CPU (the existing CPU check); the pass check is one small indexed query. Nothing is stored per day yet: history comes in Part B2.

## 44. Telegram readings through Metadosi (paid reading from the start)

> **Why:** the paid Telegram reading now starts with the person's question: they type it in the bot, pick 1 or 3 cards (each with its own price in Metadosi), pay with Stars, and then pick their cards from a new deck Astro shuffles for that reading, as a paid reading does in the app. It replaces §42's "AI insight" on a free reading. Design: docs/spec/2026-12-10-telegram-insight-design.md.

Nothing to set up: the database update (migration 0033, which lets a Telegram person's reading be a paid draw) runs with the deploy. Merge in either order with Metadosi's matching change.

**What changes for you:** a Telegram paid reading waits in **Portal → Orders** as *picking* until the person picks; if they never do, Astro picks for them after 7 days, as for app readings. A paid reading doesn't use up the person's free reading of the day.

## 45. Zi Wei Dou Shu, Part C1 (the daily insight)

> **Why:** People with a saved chart get the **daily insight** on the Chart page: today's palace and the next five days' palaces for everyone, and with a **Daily pass**, **Lean on**, **Help** and **Go easy** for today. It's the same Daily pass Numbers sells (§43): same prices, and one pass opens both. On Chart it's offered whenever Zi Wei is on, even with Numbers off; after paying, Stripe brings the person back to Chart.

**Nothing to do before or after "merge"** beyond waiting for **astro-api** to show **Success**: no database change. The pass needs its prices set in **Portal → Pricing → Daily pass** (§43, step 2); until then Chart shows the five days without an offer.

**Check afterwards (signed in, with a saved chart; in test mode, as staff, with a Stripe test card):**

1. **Chart:** under the chart, **Daily insight · 流日** shows **Today: …**, five day boxes, then **Choose a pass** with 14 days / 30 days and the price.
2. **Continue to payment** → pay with `4242 4242 4242 4242` → back on **Chart**, **Lean on**, **Help** and **Go easy** show, with **Daily pass · 14 days left** (or 30).
3. If Numbers is switched on, its tab shows the same pass as active.

**Workers Free:** reading the pass takes about 2 ms CPU; the day's lines about 1 ms. The daily insight itself is worked out in the browser.


## 46. Zi Wei Dou Shu, Part C2 (AI readings of the chart)

> **Why:** People with a saved chart can buy an AI reading of **their current ten-year period**, **this year**, or **a question**. It's written from the chart and timing only (never birth details) and checked by two other AI services, like tarot readings. The card is held at checkout and charged only once the reading passes; otherwise it's let go. Readings appear on the Chart page under **Your Zi Wei readings** and open at their own address; the "ready" email links there. "Challenge this reading" isn't offered on Zi Wei readings. Real Zi Wei readers come in Part D.

**Nothing to do before "merge".** No new secrets or Workers: it uses the AI services you already set up and the `ZIWEI_DATA_KEY` from §40. The database update (migration 0034: Zi Wei readings in `paid_reading`, and their prices) runs by itself in astro-api's build (§20).

**After the merge (about 10 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. **Portal → Pricing**, with **Test prices** selected: in **Zi Wei AI readings**, enter prices for **Decade**, **This year** and **A question** in SGD and USD, then **Save and sync to Stripe** (asks for your code). Repeat with **Live prices** when ready.
3. In the same section, turn on **Zi Wei readings on sale** and **Save**.

Zi Wei readings count toward the same **paid questions per person per day** limit as tarot AI readings, and the AI spending cap covers them too.

**Check afterwards (signed in, with a saved chart; in test mode, as staff, with a Stripe test card):**

1. **Chart:** below the monthly reading, **Your Zi Wei readings** with **Get a reading**.
2. **Get a reading:** choose **Decade** (it names your ten-year period, e.g. "ages 33–42, through Children"), **This year**, or **A question**. The price shows; **Continue to payment** → pay with `4242 4242 4242 4242`.
3. You land on the reading: **Reading your chart**, then within a minute or two the reading, with "Written by …; checked by … and …". The email "Your reading is ready" links to it.
4. **Portal → Orders:** the order shows as **Zi Wei · decade** (or this year / a question). As for tarot readings, staff never see the question or the reading.

**Workers Free:** the Zi Wei Ask screen and the list take about 1.5 ms CPU each. Each writing or checking step opens the sealed chart and builds its prompt in a few ms, less than a tarot reading's steps.


## 47. Zi Wei Dou Shu, Part C3 (Zi Wei in the Journal)

> **Why:** The Journal now holds Zi Wei too, marked **紫微** and mixed in by date with tarot readings. That covers this month's free reading (saved once a month when someone with a chart opens the Chart tab), any daily insight they save with **Save to Journal** (Daily pass holders, today only), and their paid Zi Wei readings. A **Zi Wei** filter shows only those. Patterns doesn't count them.

**Nothing to do before or after "merge"** beyond waiting for **astro-api** to show **Success**. The database update (migration 0035: the `ziwei_entry` table) runs by itself in astro-api's build (§20). Entries keep only palace and star names; the words come from the Zi Wei library when they're shown. A saved day's Lean on line stays readable after the pass ends, because it was paid for.

**Check afterwards (signed in, with a saved chart):**

1. Open **Chart**, then **Journal**: **Your month: …** is there with a 紫微 chip, once per lunar month, however often you open Chart.
2. With a Daily pass: **Chart → Save to Journal** under the daily insight, then **Journal**: **Today: …** opens with Lean on, Help and Go easy.
3. **Journal → Zi Wei** shows only Zi Wei items; **One card**, **Three pairs** and the other filters show none.
4. **Account → Download my data**: the file's `ziweiJournal` lists the saved entries.

## 48. Zi Wei Dou Shu, Part D1 (approving Zi Wei readers)

> **Why:** Readers can now ask to read Zi Wei Dou Shu with a new switch on their Desk profile, **I read Zi Wei Dou Shu**. It shows **Waiting for approval** until you or an admin approve it in the portal. Nobody gets Zi Wei requests yet: those arrive with Part D2. Turning the switch off removes the approval.

**Nothing to do before or after "merge"** beyond waiting for **astro-api** and **astro-admin** to show **Success**. The database update (migration 0036: three new columns on `reader_profile`) runs by itself in astro-api's build (§20).

**After it's live, in the portal:**

1. **Portal → Text → Legal → Reader guidelines** now has a new default section, **4. Zi Wei Dou Shu readings** (later sections move down one number). If you've edited the guidelines before, your saved version doesn't change: copy the new section in yourself. When you **Publish**, every reader is asked to accept the guidelines again before they can take requests.

**Check afterwards:**

1. As a reader with Zi Wei switched on (**Settings → Zi Wei Dou Shu** on), open **Desk → Profile**: **I read Zi Wei Dou Shu** is at the bottom. Turn it on: it says **Waiting for approval**.
2. In the portal, **Readers**: that reader shows **Zi Wei: waiting for approval** and an **Approve Zi Wei** button (owner and admins). Press it: the chip changes to **Reads Zi Wei**.
3. **Audit log**: **Approved a reader for Zi Wei Dou Shu** is listed. **Remove Zi Wei** logs **Removed a reader's Zi Wei Dou Shu approval**.
4. Back on the Desk profile (reload): it says **Approved**.

## 49. Zi Wei Dou Shu, Part D2 (Zi Wei readings by real readers)

> **Why:** People can now choose **A real reader** for a Zi Wei reading (decade, this year or a question): **Any Zi Wei reader**, or a named reader approved for Zi Wei (§48). The request reaches only approved Zi Wei readers. On the Desk it shows a number such as **ZW-4F2A**, never the person's name, along with the chart. While the reader holds it, the Desk also shows the birth details (date, time, place, solar time, Calculate as) with **Copy details**. Those details are deleted from the request once it closes: the follow-up window ends, the follow-up is answered, or it's refunded. Zi Wei requests have their own deadline (72 hours to start with). Replies are checked by AI against the chart when the reader asks for it (or always, for a locked reader). The person gets the reply, one follow-up and a review, as with tarot readers.

**Nothing to do before "merge"**. The database update (migration 0037: the `ziwei_birth` column, a small index, and the new `ziwei_reader` prices) runs by itself in astro-api's build (§20). Wait for **astro-api** and **astro-admin** to show **Success**.

**After it's live, in the portal (owner):**

1. **Pricing → Zi Wei by a real reader**: fill in the Decade, This year and A question prices (SGD and USD, Test and Live) → **Save and sync to Stripe** (your code). Each row should say **Synced**.
2. Same section: **Hours until a Zi Wei reading is due** is 72; change it if you like (24 to 168). It's also the time a reader has to answer the follow-up.
3. Turn on **Zi Wei reader readings on sale** → **Save** (your code). They show as paused until at least one reader approved for Zi Wei is taking requests.
4. **Text → Legal → Privacy notice**: the default's Zi Wei bullet now says what a reader sees and when it's deleted. If you've edited the notice before, copy that sentence in, then **Publish**.

**Check afterwards (Test mode, staff account with a saved chart; a reader approved for Zi Wei and taking requests):**

1. **Chart → Get a reading** (or `/chart/ask`): **Who reads it?** shows **A real reader · Within 72 hours**. Choose it: **Any Zi Wei reader** and the approved readers are listed, with the note that your reader sees your birth details but never your name. Pay with a test card.
2. As the reader, **Desk**: the request shows as **ZW-xxxx · 紫微 · Decade reading** in the open queue (or as an offer, if you named them). A reader who isn't approved for Zi Wei doesn't see it.
3. Claim it: the request shows the chart and **Birth details for your own checks**. Write a reply and **Send reading**.
4. As the person, the reading page shows **Read by …**, the follow-up box and **How was this reading?**. Ask a follow-up and answer it from the Desk.
5. Within 5 minutes of the answer, the birth details are gone from the request (optional check in Neon's SQL Editor, in the browser: `select ziwei_birth is null from paid_reading where id = '…'` shows `true`).
6. **Portal → Orders**: the reading shows as **Zi Wei · decade**. **Assign** lists readers not approved for Zi Wei as unavailable.

## 50. Landing v4: three ways to read, and a page for each

> **Why:** The landing page now covers all three ways to read: tarot, guidance cards and Zi Wei Dou Shu. The opening keeps its centred look; its single card back became three (a guidance card, the tarot card back and a small Zi Wei chart), each opening its section. As you scroll, the three ways turn from one into the next. Each way also has its own page for search engines: `/tarot/`, `/guidance-cards/` and `/zi-wei-dou-shu/`, in English and under `/zh/`. That makes 8 pages in the sitemap, each with its own title, description, share image and questions. No page scrolls sideways on a phone. Design: docs/spec/2026-12-10-home-v4-design.md.

**Merge order:** switch on **guidance cards** (§37, **Portal → Site settings → Guidance cards → Offer guidance cards**) and the **Chart tab** (§40, **Portal → Site settings → Zi Wei Dou Shu → Show the Chart tab**) first. The landing page goes live on merge, and it sends people to both. No secrets, no database update.

**Portal wording:** **Portal → Text → Landing** (English and 中文) has new groups: **Opening** (including the three ways' labels), **Side menu**, **Three ways**, **Tarot**, **Guidance card**, **Zi Wei Dou Shu**, and one group per service page. The groups for the old Deck, Pairs and Your deck chapters are gone; anything you edited there no longer shows. The opening's headline is now "A card for today. / A chart for your life." (中文 "今天，抽一张牌。/ 一生，排一张盘。").

**After the merge, once (about 10 minutes):**

1. Wait until **Workers & Pages → astro-landing** shows **Success** under Deployments.
2. **Search Console → URL inspection**: for each new page, paste the address → **Request indexing**: `https://astro.midnightpoetry.studio/tarot/`, `/guidance-cards/`, `/zi-wei-dou-shu/`, `/zh/tarot/`, `/zh/guidance-cards/`, `/zh/zi-wei-dou-shu/`. The sitemap brings them in anyway; this is faster.
3. Bing and Yahoo: nothing to do. The deploy's IndexNow ping names all 8 pages.

**Check afterwards:**

1. `https://astro.midnightpoetry.studio/sitemap.xml` lists 8 pages.
2. On a phone, open the home page: three objects at the top (guidance card, tarot card back, chart). Tapping **Tarot** scrolls to the tarot section. Swiping sideways never moves the page.
3. **validator.schema.org → Fetch URL** → `https://astro.midnightpoetry.studio/zi-wei-dou-shu/`: Organization, WebSite, BreadcrumbList and FAQPage, no errors.
4. Paste `https://astro.midnightpoetry.studio/zi-wei-dou-shu/` into a chat: the preview shows the chart image and the Zi Wei title.
5. **astro-landing → Deployments → the latest → View build log**: `indexnow: told search engines about 8 pages (200)` or `(202)`.

**Workers Free:** the landing page is still plain files. No Worker runs when someone visits.

## 51. Numbers, Part B2 (numbers for the date, 90-day history, desktop layout)

> **Why:** pass holders get **Numbers for the date** (any of the next 7 days, worked out from the date alone, the same for everyone) and **Your last 90 days** (each day they opened with a pass, as it was on the day). A day's numbers are now kept once they're opened, so they can't change during the day. On a computer, both top 5 lists sit side by side with the reasons beside them.

**Before "merge":** nothing.

**After the merge (about 5 minutes):**

1. Wait until **astro-api** shows **Success**. The database update (migration 0038: one new table, `number_day`) runs by itself in its build. The stored days are encrypted with the existing Numbers data key; the portal can't read them.

**Check afterwards (with a test pass, §43):**

1. **Numbers** (phone): under the top 5 and the week, two links: **Numbers for the date** and **Your last 90 days**.
2. **Numbers for the date**: 7 days from today; each shows the Universal Day, the weekday's planet, the day pillar, the number of the date and both top 5 lists. A second account with a pass sees the same numbers for the same date.
3. **Your last 90 days**: today is listed with its number of the day, the #1 four-digit number and the #1 set. **Journal** has a **Numbers** chip that opens it.
4. **Edit details**, then reopen Numbers: today's numbers are worked out again from the new details; earlier days stay as they were. **Turn Numbers off** deletes all the kept days.
5. **On a computer**: both lists side by side, and clicking a number shows its reasons in the third column.
6. **Account → Download my data**: the `numbers` part now has a `days` list.

**Workers Free:** a day is worked out once (about 3 ms) and then read back (one small query and a decrypt). Numbers for the date is about 2.3 ms per request. Old days are trimmed when a new one is kept, so there's nothing to schedule.

## 52. Numbers, Part B3 (Portal → Numbers and the Daily passes in Orders)

> **Why:** you can now tune how many points each layer gives a digit, for people's own numbers and for the numbers for a date, without a code change. You save a draft, check it in the preview, and publish it with your authenticator code. Each person starts using a new version at their next local midnight, so nobody's numbers change during the day. Published versions are kept as a record and can't be changed. **Orders and refunds** also lists the newest paid Daily passes, with a link to each payment in Stripe.

**Before "merge":** nothing.

**After the merge (about 10 minutes):**

1. Wait until **astro-api** and **astro-admin** both show **Success**. The database update (migration 0039: one new table, `numbers_weights`, and the portal's read access to the passes list) runs by itself in astro-api's build.
2. Nothing to set: until you publish a version, the app keeps the built-in points (shown as **v0**).

**Check afterwards (signed in to the portal as the owner):**

1. **Numbers** is in the side menu (owner only; admins don't see it). It shows whether Numbers is on (changed in **Site settings**), the two points tables with **Live** and **Draft**, the **Preview**, **History** and the fixed safeguards.
2. Change one draft point: the preview's **Draft** column changes straight away. **Save draft**, then **Publish v1** and enter your code. The heading shows **Live v1**; **Audit log** shows "Published Numbers points" with each changed point.
3. To go back, **History → v0 → Copy to draft**, then publish that.
4. **Orders and refunds**: a **Daily passes** section under the orders, with **Open in Stripe** for each paid pass. To refund one, refund the full amount in Stripe; the pass ends when Stripe confirms.

**Workers Free:** one extra small query per Numbers request (which points apply today). The preview is worked out in your browser.

## 53. Data keys: forgiving format, and a warning in the portal

> **Why:** The Chart and Numbers tabs stayed hidden with their switches on, because astro-api didn't accept `ZIWEI_DATA_KEY` and `NUMBERS_DATA_KEY` as saved. Now astro-api ignores stray spaces or line breaks around a data key and accepts capital A–F, since those are only formatting. **Portal → Site settings** shows an orange note under the Zi Wei or Numbers switch while astro-api still can't use that key, saying which secret and what it must look like. astro-api's `/api/health` now also answers yes/no per key, and never shows anything about the key itself.

**Nothing to do before "merge".** Wait for **astro-api** and **astro-admin** to show **Success**.

**After it's live:**

1. **Portal → Site settings.** If there's no orange note under **Zi Wei Dou Shu** or **Numbers**, the keys are fine: reload the app and the tabs show (with their switches on).
2. If a note shows, that key still isn't usable. In your password manager, make a new value of **64 characters, numbers only**. Then go to **dash.cloudflare.com → Workers & Pages → astro-api → Settings → Variables and secrets**, tap the pencil on that secret, paste the value and **Deploy**. Reload **Site settings** after a minute and the note is gone. Nobody could save anything with the old key, so replacing it loses nothing.

## 54. Numbers: a free pick (one 4-digit number and one set of 6 + extra)

> **Why:** owner decision (10 Dec): the free Numbers view also shows **Your free pick today**, one 4-digit number and one set of 6 + an extra number, under the number of the day. They're the **#5** of each top 5 list, so the Daily pass still has the #1 to #4 and the reasons. To give it, the free view now works out the whole day once and keeps it (encrypted, 90 days, as pass holders' days already were), and the privacy notice says so.

**Before "merge":** nothing.

**After the merge (about 5 minutes):**

1. Wait until **astro-api** shows **Success**. No database change.
2. **Portal → Text → Legal → Privacy**: if you've edited the privacy notice there before, add the sentence about kept days to its "Numbers details" line yourself (the new default only shows where the page hasn't been edited): "We also keep the numbers worked out for each day you open Numbers, for 90 days, so they stay the same all day and you can look back. All of this is encrypted with a key only the app holds, our staff can't open it, and you can turn Numbers off at any time, which deletes it." This goes to the lawyer with the rest of Numbers.

**Check afterwards (signed in, no pass):**

1. **Numbers**: under **Number of the day**, a box **Your free pick today** with a 4-digit number and six numbers with a "+ n" extra, and the line about the Daily pass. Reload: the same numbers.
2. With a test pass, the free pick is the **5th** row of each top 5 list.
3. The fixed line at the bottom is still there.

**Workers Free:** the free view now works out the whole day on the first visit (about 3 ms; under 10 ms on a cold start) and reads it back after that.

## 55. Zi Wei and Numbers inside the Telegram bot (Metadosi, step 1: free views)

> **Why:** owner decision (11 Dec): the Metadosi bot offers Zi Wei and Numbers like tarot. In the bot, `/ziwei` and `/numbers` (or their buttons) open a Telegram page served by this app at `/tg/ziwei` and `/tg/numbers`. Step 1 is free only: the Zi Wei chart and monthly reading, and the free Numbers view (number of the day, personal day, free pick). Daily pass and AI readings come later.

**How it works, in short**

- Telegram hands the page signed launch data. The page sends it, unread, to `POST /api/tg/session`; the api forwards it over the **METADOSI** service binding (`verifyLaunch`, signed with `PARTNER_METADOSI_KEY` like every partner call). Metadosi checks Telegram's signature with the bot's token (the token never leaves Metadosi) and the bot's own switches, and answers with the random partner person id only. No Telegram id, name or phone number reaches Astro.
- The api answers with a 30-minute token held in page memory (never a cookie or storage), for that one feature.
- **Zi Wei:** the chart is worked out in the phone, as on the website. Nothing is sent to the server.
- **Numbers:** the birth details are sent with each request to `POST /api/tg/numbers/today` and **nothing is stored** (no profile, no kept day). Same rules as the app: 18+ tick, disclaimer, no game names, no AI, nothing in chat or reminders.
- Birth details are remembered only if the person ticks "Remember on this phone": Telegram's secure storage (phone Keychain/Keystore). Telegram Desktop and Web keep nothing. "Forget" removes it.
- `/tg/*` gets its own Content-Security-Policy (no Turnstile; only Telegram Web may frame it).

**Before "merge":** nothing. No database change, no new secret (uses `PARTNER_METADOSI_KEY` and the METADOSI binding from §42).

**After the merge (about 5 minutes):**

1. Wait until **astro-api** shows **Success**.
2. Zi Wei and Numbers each show in Telegram only when: **Settings → Telegram readings** is on, the feature itself is on (Zi Wei / Numbers switches) and its keys are set. The partner status now tells Metadosi about each one.
3. Then the Metadosi side (its PR, migration 0027, Settings → Readings per bot).

**Check afterwards:**

1. Open `https://astroapp.midnightpoetry.studio/tg/ziwei` in a normal browser: it says to open it from the Telegram bot, and nothing else loads.
2. Response headers on `/tg/ziwei` show the `/tg/*` CSP with `frame-ancestors https://web.telegram.org`. If the SPA fallback doesn't pick up the `_headers` rule, tell Claude.
3. In the bot: `/ziwei` → **Open my chart** → enter birth details → chart and this month's reading. `/numbers` → tick 18+ → today's free view.

## 56. Telegram pages: the Daily pass for Stars (Metadosi, step 2)

> **Why:** owner decision (11 Dec): the Daily pass is also sold inside the Metadosi bots, for Telegram Stars. On `/tg/numbers` it opens the full view for today (top 5 lists, reasons, core numbers, the week); on `/tg/ziwei` it opens the daily insight (Lean on, Help, Go easy).

**How it works, in short**

- The pass lives in **Metadosi**, not here: Metadosi takes the Stars and keeps the pass. When a page opens, `verifyLaunch` now also answers with the pass's last day and the prices the person may buy at; the 30-minute page token carries that last day. Nothing about a Telegram pass is stored in this database, and nothing changes for passes bought in the app.
- Buying: the page sends `POST /api/tg/pass/invoice` with its token and Telegram's launch data; the api forwards it to Metadosi (`passInvoice`, signed), which checks it like a launch and answers with a Telegram invoice link (only `https://t.me/$…` or `https://t.me/invoice/…` are accepted). The page opens Telegram's own payment sheet, then asks for a new session until the pass shows.
- `POST /api/tg/numbers/today` returns the full day while the pass runs (still worked out per request, never kept). `POST /api/tg/ziwei/day` returns the day's Lean on lines by palace only with a pass; the chart never leaves the phone.
- In Telegram, "numbers for another date" and the 90-day history aren't offered (nothing is kept for Telegram people).

**Before "merge":** nothing. No database change, no new secret.

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. Then the Metadosi side (its migration 0028, Settings → Readings → Daily pass).

**Check afterwards:** in the bot, as a signed-up person, open Numbers, buy a 14-day pass with Stars: the page shows today's top 5 lists within a few seconds. Open Zi Wei: the daily insight shows Lean on, Help and Go easy.

## 57. Telegram pages: Zi Wei AI readings for Stars (Metadosi, step 3)

> **Why:** owner decision (11 Dec): Zi Wei AI readings (this ten-year period, this year, or a question) are also sold inside the Metadosi bots, for Telegram Stars. Real-reader readings stay in the app only.

**How it works, in short**

- The chart is worked out on the person's phone, so the order starts on `/tg/ziwei`: the page sends `POST /api/tg/ziwei/order` with its token, Telegram's launch data, the scope, the question, the finished chart and today's decade and year timing. Never the birth details.
- The api checks the chart's shape, the question (the same safety screen as the app), that **Zi Wei AI readings are on sale** (Portal setting, shared with the app) and the AI services, then asks Metadosi for a Stars invoice (`ziweiInvoice`, signed, launch data checked again). Only then is a `paid_reading` row created: `service ziwei`, `currency xtr`, the Stars price, the partner id, no user, the chart **sealed** with `ZIWEI_DATA_KEY` as for app orders, status `awaiting_payment` (expires after an hour like any checkout).
- When the Stars arrive, Metadosi calls `payZiwei` (signed; idempotent on the Telegram charge id; accepted even if Telegram readings were switched off meanwhile, since the person has paid). The row goes to `writing` and the usual writer and two checkers run. Metadosi is told when it's ready or refunded and fetches it with `insightStatus`, then sends it in the chat. A failed reading is refunded in Stars by Metadosi.
- Forget (a person's `forgetPerson`) also replaces a finished Zi Wei order's sealed chart with random bytes.

**Before "merge":** nothing. No database change (`paid_reading` already allows partner Zi Wei rows), no new secret. `ZIWEI_DATA_KEY` must already be set (it is, for app readings).

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. Then the Metadosi side (its migration 0029, Settings → Readings → Zi Wei → AI readings for Stars).

**Check afterwards:** in the bot, as a signed-up person, open Zi Wei, build the chart, pick **This year** under **An AI reading**, pay with Stars. The page says the reading is on its way; within a few minutes the bot sends "Your Zi Wei reading · This year".

## 58. Telegram: tarot readings bought by card (Metadosi web shop)

> **Why:** owner decision (11 Dec): Metadosi sells tarot reading packs by card on its own web shop (Stripe on Metadosi's account, Managed Payments). In the bot, a person can use one of those readings instead of paying Stars for **Ask a question**.

**How it works, in short**

- Nothing changes for the person in Astro: Metadosi still calls `orderInsight` once it has been paid, and Astro shuffles a paid deck, the person picks, and the usual writer and two checkers run.
- `orderInsight` now takes **either** `stars` (as before, with Telegram's charge id) **or** `credit: { currency: "sgd", minor }` with a charge id of the shape `mdc_…` (Metadosi's id for that one use of a reading). Mixing the two, or a charge id of the wrong shape, is refused. The row is saved with `currency sgd` and the reading's share of the pack price in cents, so Astro's own order list shows real money. It is still a partner order: no Stripe here, no email, no refund from Astro.
- On a failed reading Astro marks it refunded and tells Metadosi as before; Metadosi gives the reading back to the person's pack. A refund of the card payment itself is done in Metadosi (Activity → Payments).
- Migration `0040_partner_credit` widens `paid_reading_partner_check`: a partner row may be `xtr` (any charge id) or `sgd` (only an `mdc_…` charge id).
- Migration `0041_partner_credit_usd` (11 Dec): Metadosi now sells packs in SGD in Singapore and USD elsewhere, as Astro does, so `credit.currency` may be `sgd` or `usd`, and a partner row may be `usd` with an `mdc_…` charge id too. Merge this before Metadosi's change that sells USD packs; until then a USD reading is refused and Metadosi gives it back.

**Before "merge":** nothing. The migration runs in the astro-api build, and nothing sends credit orders until the Metadosi side is merged and switched on.

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. Then the Metadosi side (its migration 0030, Settings → Card sales → Tarot readings).

**Check afterwards:** buy a tarot pack on the Metadosi shop, then in the bot ask a question and tap **Use 1 of your readings**. Astro's Admin → Orders shows the order as Telegram, in S$.

## 59. Numbers: "Feels right" / "Not for me" marks

> **Why:** owner decision (16 Dec). Past draw results can't improve any pick (every draw is independent), so Numbers improves the honest way: people mark picks that feel right or not, and their own lists lean that way from the next day. Nothing here says or implies better odds.

**How it works, in short**

- At the end of **Why this number** (pass holders, all 10 picks) and under **Your free pick today** (everyone, the #5 of each list) there are two buttons: **Feels right** and **Not for me**. Tapping the chosen one again takes the mark back. Marked rows show a small tag.
- Each mark gives every digit in that pick +1 or −1 (each digit once; for a set, the digits of its six main numbers). From the next day those net marks become a **Your taste** layer in the digit scores, shown in the reasons ("You marked numbers with 9 as feeling right · +2"). Today's lists never change: they're kept the first time they're opened.
- Marks are kept 90 days in one sealed row per person (`numbers_taste`, under `NUMBERS_DATA_KEY`; the portal's role can't read it). **Reset my taste** on the Numbers tab clears them; **Turn Numbers off** and deleting the account delete them; changing the details drops that day's marks; **Download my data** includes them.
- **Portal → Numbers** has a new personal layer, **Your taste**: the most points marks can give one digit (0–5, default 3; 0 turns the effect off while keeping the buttons). Versions published before this keep the default 3.
- Migration `0042_numbers_taste`. The privacy notice's Numbers line now mentions the marks; if you edited it in **Portal → Text → Legal**, add the words about marks there too.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Numbers tab, tap **Feels right** under your free pick; the note under the buttons appears. Tomorrow, open a pick's reasons: the digits you marked show the new line.

## 60. Zi Wei: the detailed chart (Part E1)

> **Why:** owner request (20 Dec), plan `claude/zi-wei-detailed-chart-plan.md`, boards E1–E5. The chart gets a classic, detailed view next to the simple one.

**How it works, in short**

- The Chart tab has a **Simple | Detailed** switch. Simple is the chart as it was. The choice is remembered on that device (it starts on Simple).
- **Detailed:**
  - Each palace shows every star in Chinese, written top to bottom: main stars, the 14 helpful and testing stars, and the 38 minor stars (杂曜).
  - It also shows brightness and the birth year's transformations, the 长生 and 博士 spirits, the ten-year ages, 身, the palace and its stem and branch.
  - On wide screens it adds the 将前 and 岁前 spirits, the 小限 and 流年 ages, and the directions round the edge.
- **The centre** shows the first word of the account's name and 阳男 / 阴男 / 阳女 / 阴女. It shows these only on the person's own chart, never on the Reader Desk or in Telegram. It also shows the bureau, 命主 and 身主, the four pillars, the lunar birth date and hour, the age (Chinese count) and whether the hour came from sun time.
- **The trines (三方四正)** of the picked palace are drawn as a triangle, with a dashed line to the palace opposite. The palace in words lists its minor stars, spirits, ages, direction and trines.
- **Nothing new is saved or sent.** The phone recasts the saved chart to get the extra detail. If a chart was saved by a different engine version, Detailed shows the simple chart with a short note.
- **The only server change:** `/api/ziwei/me` also returns `firstName` (the first word of the account's name, read fresh each time, never sealed with the chart).
- **Short English meanings for the minor stars and spirits come in Part E5.** For now they show in Chinese.
- **New portal wording:**
  - **Portal → Text:** 23 new lines under "Zi Wei chart".
  - **Zi Wei library:** 12 direction labels and 4 阳男/阴女 labels (English and 中文).
- No migration.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Chart tab, tap **Detailed**. The palaces fill with stars, the centre shows your first name and 阳/阴, and tapping a palace moves the triangle.

## 61. Zi Wei: decades and years on the detailed chart (Part E2)

> **Why:** plan `claude/zi-wei-detailed-chart-plan.md`, board E4.

**How it works, in short**

- **Under the detailed chart:** a row of **ten-year periods**, each with its ages, stem and branch, and the year it starts. The current one says **Now**.
- **Tapping a period** lays it over the chart in **teal**:
  - each palace gets the decade's name for it (大命, 大财 …);
  - stars get the decade's transformations (大禄 大权 大科 大忌);
  - its moving stars (运禄, 运羊 …) join the minor stars.
- **A second row** shows that period's ten years. **Tapping a year** adds it in **rose**: 流命 …, 流禄 …, and the year's moving stars (流禄 流羊 流陀 流昌 流曲 流魁 流钺 流马 流鸾 流喜).
- Tapping the year again, or **Birth**, takes it off.
- **The palace in words** says which decade and year palace it is, the four transformations each stem gives, and the moving stars in it.
- **Nothing is saved or sent:** the phone works each period and year out from the saved chart.
- **Portal → Text:** 11 new lines under "Zi Wei chart".
- No migration; no server change.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Chart tab, choose **Detailed**, then tap the period marked **Now** and the year marked **Now**. Teal 大 and rose 流 tags appear on every palace.

## 62. Zi Wei: the 四化 and 飞星 lenses on the detailed chart (Part E3)

> **Why:** plan `claude/zi-wei-detailed-chart-plan.md`, boards E2 and E3.

**How it works, in short**

- The detailed chart gets a lens switch: **Trines 三合** (as before), **Four 四化** and **Flying 飞星**.
- **Four 四化:**
  - Arrows run from the birth year's **来因** palace to where its 禄 权 科 忌 land. 来因 is the palace from 寅 to 亥 whose stem is the year's stem.
  - Every palace whose own stem transforms a star inside it gets a **自禄 / 自权 / 自科 / 自忌** tag (自化).
- **Flying 飞星:**
  - Arrows run from the picked palace to where its stem sends 禄 权 科 忌, and those stars get 飞 chips.
  - Tapping another palace flies from that one.
- **The palace in words** gets one line for the lens (where the transformations go, with palace names) and, if it has any, its 自化.
- **Nothing is saved or sent.**
  - The stem table matches the engine, and a test checks it against every reference chart and the decade and year stems.
- **Portal → Text:** 9 new lines under "Zi Wei chart".
- No migration; no server change.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Chart tab, choose **Detailed**, then **Flying**. Four arrows leave the Life palace, and their stars show 飞 chips.

## 63. Zi Wei: 八字 luck periods (大运) and 十神 on the detailed chart (Part E4)

> **Why:** owner, 20 Dec ("add the list within the left out"). Plan `claude/zi-wei-detailed-chart-plan.md`.

**How it works, in short**

- **The detailed chart's centre** shows each pillar's **十神** above its stem (年, 月 and 时 against the day stem; the day pillar says **Self / 日主**).
- **Under the timeline, a Luck periods (八字 大运) row** shows the eight ten-year pillars. Each has its 十神, age and start year, and the current one is outlined.
- **A line under the row** says when the periods start and which way they run, and that 八字 is a separate system shown alongside.
- **Worked out from the chart's own date and two-hour period.** No birth minute is needed, so it also shows on the Reader Desk and in Telegram. The solar term is placed to within two hours (about ten days of the start age).
- **Tests check it** against the lunar-typescript library on every reference chart: same pillars, start within 20 days. That library is used only in tests, so the app doesn't grow (the engine is still 151 KB gzipped).
- **Portal → Text:** 6 new lines under "Zi Wei chart".
- No migration; no server change.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Chart tab, choose **Detailed** and scroll under the timeline. The eight luck periods show, with the current one outlined.

## 64. Zi Wei: short meanings on the detailed chart (Part E5)

> **Why:** plan `claude/zi-wei-detailed-chart-plan.md`. The detailed chart showed minor stars, spirits and 十神 in Chinese only.

**How it works, in short**

- **On the detailed chart, the palace in words** now gives each minor star a short meaning (天喜 "good news, celebrations"). Each of the four spirits gets one too (博士 大耗 "Big spend: larger outgoings").
- **The luck periods** say what the current pillar's 十神 means ("Now, 甲辰: 比肩 · Peer: friends and equals").
- **96 meanings in English and 中文:** 38 minor stars, 48 spirits and 10 十神.
  - Claude's own wording, kept to the safety rules: no lifespan, illness or fixed fate. Darker traditional names get gentle meanings, e.g. 丧门 "Heavy news: be there for others", 病 "Ebb: energy runs lower".
  - A test checks every meaning is there in both languages, short, and free of those topics.
- **They're in the Zi Wei library** (keys `ziwei.gloss.<set>_<key>.text`), so the portal can edit them once its Zi Wei library page is built (with the admin rebuild).
- **Not in this part:** brightness for the eight minor stars iztro leaves blank. Schools disagree, so it waits for the owner to choose a source.
- **Portal → Text:** 1 new line under "Zi Wei chart".
- No migration; no server change.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** on the Chart tab, choose **Detailed** and tap a palace. Under **Minor stars** each star has a short meaning.

## 65. Three ways to read, Part A (Tarot, Oracle, Tarot + Oracle)

> **Why:** owner request and decisions (20 Dec), plan `claude/oracle-expansion-plan.md`, spec `docs/spec/2026-12-20-three-ways-design.md`, boards W1–W4, W7, W8. People with an account choose how to read cards on Today: **Tarot**, **Oracle** or **Tarot + Oracle** (the guidance card). Oracle readings are new and stay hidden until you switch them on.

**How it works, in short**

- **Today** gets one switch at the top: **Tarot · Oracle · Tarot + Oracle**, kept for next time. It shows only the ways you offer: Oracle needs **Offer oracle readings** on, Tarot + Oracle needs **Offer guidance cards** on. With both off, Today looks as it does now.
  - **Tarot:** today's card and Three pairs, with no guidance card (the old "None").
  - **Tarot + Oracle:** the same draws with a guidance card; its row now offers **Theme · Advice** (Both comes in Part B).
  - **Oracle:** **Oracle card of the day** and **Oracle three** (Keep · Release · Embrace), each once a day, separate from the tarot draws. Guests keep their one tarot card.
- Oracle readings use Astro Oracle's 52 cards, always upright, sealed and checkable like the tarot. The card of the day shows the card's message and **Try today** (its Advice line); Oracle three shows each position's line and the card's message.
- **Log a draw** gets the same switch. **Oracle** logs 1–3 cards from your own oracle deck in your own words (free; an AI reading of these comes with paid oracle readings in Part C).
- **Journal** gets an **Oracle** filter; **Patterns** counts oracle readings among its oracle cards (not in the tarot numbers); **Verify**, share images and **Download my data** include oracle readings. 7-day check-ins stay about tarot readings.
- **Existing people:** the database update sets everyone who had chosen **None** to **Tarot**, and everyone else (Theme or Advice) to **Tarot + Oracle** with their role. New accounts start on **Tarot**.
- **New portal wording:** **Portal → Text → Three ways to read** (58 lines, English and 中文).
- Migration `0043_oracle_readings`: `user.read_mode`, oracle spreads and the `astro_oracle` / `own_oracle` decks on `draw_session`, the `oracle` stage on `draw_deck` (always upright), the `own_oracle_card` table, and a guard that keeps guidance cards off oracle readings.

**Before "merge":** nothing.

**After the merge (about 10 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. **Portal → Text → Three ways to read**: read the new lines, especially the three position lines (Keep · what is already serving you, Release · what you're ready to put down, Embrace · what wants more room), in English and 中文. Edit and **Publish** anything you like.
3. **Portal → Site settings → Guidance cards**: turn **Offer oracle readings** on, then **Save changes**.

Turning it off stops new oracle readings. Readings already started can still be finished and read, and people can still log draws from their own oracle deck.

**Check afterwards (in the app, signed in):**

1. **Today** shows **Tarot · Oracle · Tarot + Oracle** (Tarot + Oracle only while guidance cards are on). Your choice is kept when you reload.
2. **Oracle → Draw your oracle card**: the fan of 52, then the card with its message and **Try today**. **Verify** shows **Astro Oracle · 52 cards**.
3. **Oracle → Draw three oracle cards**: pick three; the reading shows Keep, Release and Embrace. Both rows on Today then say **See today's reading**, and your tarot draws are still free to draw.
4. **Tarot + Oracle**: the role row shows **Theme · Advice**; **Tarot** shows no guidance row and the draws have no guidance card.
5. **Log a draw → Oracle**: type two cards and words for one; the saved draw shows them exactly. **Journal → Oracle** lists it with your oracle readings.

**Workers Free:** no new Worker requests. An oracle reading shuffles 52 cards in the same single database call as a tarot draw (measured locally: 1.7 ms median CPU to start Oracle three, 2.6 ms for Today with oracle readings, 0.8 ms to change the way to read). Oracle faces and meanings are the same small files the guidance card already loads.

## 66. Zi Wei: AI readings use the detailed chart (Part E6)

> **Why:** owner, 20 Dec, item 5 of the added list. Plan `claude/zi-wei-detailed-chart-plan.md`.

**How it works, in short**

- **At checkout, the app sends what only it can work out:** each palace's minor stars and four spirits, and the decade's and year's moving stars (运禄 … 流禄 …).
  - The server accepts known keys only. Anything else is refused, so nothing free-form can reach the AI.
  - The detail is sealed with the reading's chart under `ZIWEI_DATA_KEY`, like the chart.
- **The AI writer and both checkers now also see:**
  - the minor stars, with their short meanings, and the spirits of the palace being read;
  - the moving stars of the decade and the year;
  - where the birth year's transformations start (来因宫), and every 自化;
  - where the palace being read sends its own transformations (飞星).
  - The writer is told these are secondary: use a few, briefly.
- **Still never sent to the AI:** name, birth date, time or place, 八字, or the sex label.
- **Readings bought before this, or from an older copy of the app, still work.** They get 来因, 自化 and 飞星 (worked out from the chart) but no minor stars.
- **About 500–700 more tokens per reading.**
- **Real readers:** they already see the detailed chart on their Desk (Part E1), so nothing changes for them.
- No migration; no new settings.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set.

**Check afterwards:** buy a Zi Wei year reading in test mode. The reading may mention a minor or moving star (流禄, 天喜 …) alongside the main ones.

## 67. Numbers: pattern numbers, a 2-year daily record and learning

> **Why:** owner decision (20 Dec). Four classic digit methods join the 4-digit ranking, worked from the person's own dates (never from draw results). How they're worked out is shown only in the portal, each day is recorded for 2 years, and the methods learn from people's marks over the weeks. Nothing here says or implies better odds.

**How it works, in short**

- **Pattern numbers**, worked out each day from the person's birth date and today's date: **today's heart** (the 8 birth digits and today's day and month, 12 digits, folded to 4 by adding neighbours and keeping the last digit), its **mirror** (+5 to each digit) and its **opposite** (each digit from 9). Each gets a small whole-number bonus in the 4-digit ranking, so one reaches someone's top 5 now and then (about 1 day in 12 at the default 2 points). The **birth number** (the birth date folded) never changes, so it gets no bonus and is shown only in the portal.
- **What people see:** nothing new, except that a pattern number in their top 5 has one plain line in its reasons: "One of today's pattern numbers · +2". The method and the workings are never sent to the app.
- **Learning:** a Feels right / Not for me mark on a pattern number also teaches its method, for that person: +1 or −1 per mark, fading by half every 180 days (about a twentieth after 2 years). From the next day, the method's bonus for them moves by that much, capped by **Learning** in Portal → Numbers. Reset my taste clears it.
- **Daily record:** for each day a person opens Numbers, one small sealed row (`numbers_record`, under `NUMBERS_DATA_KEY`): that day's pattern numbers, which reached the top 5, and their marks on them. Kept 2 years. In Download my data; deleted when Numbers is turned off or the account is deleted; a day's record is dropped when the details change. The portal's database role can't read it.
- **Weekly counts** (`numbers_method_week`): per week and method, how often its number reached a top 5 and how many Feels right / Not for me marks it got. Counts only, no people or numbers; the portal can read them.
- **Portal → Numbers:**
  - four new points rows: Today's heart, Mirror, Opposite (0–5, default 2) and Learning (0–5, default 2; 0 turns learning off). Versions published before this read them as 2.
  - **Preview** shows the pattern workings for the test birth date and day: every row of the fold, the four numbers, and where they land in the live and draft top 5.
  - **Pattern methods · last 4 weeks:** the counts and a suggested change per method (up 1 when marks lean clearly to Feels right, down 1 when they lean to Not for me; needs 30 showings and 20 marks). **Copy suggestions to the draft**, then save and publish with your code as usual.
- Migration `0044_numbers_patterns`. The privacy notice's Numbers line now mentions the 2-year record; if you edited it in **Portal → Text → Legal**, add that sentence there too.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** and **astro-admin** show **Success**. Nothing to set. Days already opened today keep their numbers; the bonus starts with each person's next new day.

**Check afterwards:** Portal → Numbers → Preview: set a birth date and day, and check the workings appear under the two columns.

## 68. Three ways to read, Part B (Tarot + Oracle: Both)

> **Why:** owner decision 3 (20 Dec), plan `claude/oracle-expansion-plan.md`, spec `docs/spec/2026-12-20-three-ways-design.md` §6, §16, boards W5 and W6. Tarot + Oracle can now draw **two** guidance cards: a **Theme** card before the tarot and an **Advice** card after it, from the same 52.

**How it works, in short**

- **Today → Tarot + Oracle:** the role row is now **Theme · Advice · Both**, kept for next time.
- **Both:** the Theme card is drawn first, then the tarot, then the Advice card from the same sealed shuffle. The Theme card's place shows dimmed and can't be picked again, so the two are never the same card.
- **The reading:** the Theme card above the tarot, the Advice card below it, and **Read both messages** opens the two together. Journal shows "Guidance · Hope · Patience"; share images show both on one gold line; **Verify** checks both picks against one seal; **Download my data** includes both.
- **Ask, AI reading:** **Theme · Advice · Both**. The reading is written once both cards are drawn, opening with the theme and closing with the advice.
- **Ask, a reader who reads oracle cards:** **One card** (the reader chooses Theme or Advice, as now) or **Two cards** (the first drawn is the Theme, the second the Advice; the reader doesn't choose). Any reader and tarot-only readers: no guidance cards, as now.
- No extra cost. Logging a draw from your own deck still takes one guidance card.
- **New portal wording:** **Portal → Text → Guidance card** (18 new lines, English and 中文). Ask's AI options now read **Theme · Advice · Both** with one note under them for each choice; the old "Theme · drawn first" and "Advice · drawn last" lines are gone.
- Migration `0045_guidance_both`: `both` allowed for the guidance role, Ask's remembered choice and a guidance card; `advice_pick` and `advice_picked_at` on `guidance_card`, with a guard that keeps the two picks apart.

**Before "merge":** nothing.

**After the merge (about 5 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. **Portal → Text → Guidance card**: read the new lines (Both, the two-card notes on Ask, "Read both messages", the Desk note for two cards) in English and 中文. Edit and **Publish** anything you like.

Nothing to switch on: Both appears wherever guidance cards are offered (**Portal → Site settings → Guidance cards → Offer guidance cards**).

**Check afterwards (in the app, signed in):**

1. **Today → Tarot + Oracle**: the role row shows **Theme · Advice · Both**. Choose **Both**; it is kept when you reload.
2. **Draw today's card**: draw the Theme card, then your tarot card, then the Advice card (the Theme card's place is dimmed). The reading shows both; **Read both messages** opens the two; **Verify** shows the oracle seal with two picks.
3. **Ask → AI reading → Add a guidance card → Both**: pay with a test card; draw the Theme card, the tarot, then the Advice card; the reading is written after the second card.
4. **Ask → A real reader** who reads oracle cards **→ Two cards**: after the person draws both, the reader's Desk shows both cards marked Theme and Advice, with no role switch.

**Workers Free:** no new Worker requests. Both seals the same single 52-card shuffle as one guidance card (measured locally: 1.6 ms median CPU to start a draw with Both, against 1.5 ms with one card); the second pick is one small database update.

**Smaller app download (also in this PR):** the app's first download carried the portal's notes for every line of wording (label, where it shows, length limit), which the app never uses. It now carries only the wording itself: about 20 KB less to load on every first visit (Draw today's card: 200 KB down to 180 KB, gzipped), which also brings it back under the app's 200 KB budget that the new lines had just tipped over. Nothing to do; the portal's **Text** pages are unchanged.


## 69. Zi Wei: share this month as an image

> **Why:** owner, 20 Dec, "Build it" (all three recommendations). Plan `claude/zi-wei-month-share-plan.md`, mockups S1–S4.

**How it works, in short**

- **"Share this month" sits under the monthly reading.** It's there for signed-in people on the Chart tab and for guests trying Zi Wei on the landing.
- **It opens the same share sheet as a card reading:** Story or Square, a preview, Save image and Share…
- **The image shows:**
  - this month's palace lit, in its real place on a plain 4×4 square (the other cells are empty), with the month's name (冬月 …) in the middle;
  - the palace name, its stars (or which stars it borrows), and where the month's 禄 and 忌 land.
- **Lines are off by default.** With the tick on, it adds the first sentence of Focus, Help and Watch.
- **Never on the image:** birth date, time or place, name, or any other palace's stars. The image is made on the phone, like card shares.
- English and 中文. No migration, no new settings, no new server code. The share count uses the existing `/api/count/share`.
- New wording keys (Site wording → Share): `app.share.zw_*`.

**Before "merge":** nothing.

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. Nothing to set.

**Check afterwards:**
1. Open the **Chart** tab and scroll to this month's reading.
2. Tap **Share this month** and check that the preview lights the palace named in the reading.
3. Tick **Include the month's lines**, then switch to **Square**. Both should still fit inside the image.

## 70. Zi Wei: an all-English choice for the month's share image

> **Why:** owner, 20 Dec, "Both": keep the Chinese look, and offer an all-English image.

- **In English, the "Share your month" sheet has a new tick, "Chinese names".** It's on by default, which keeps the image as it is.
- **Turning it off** puts English names in front, with the Chinese small underneath:
  - **Career** (官禄) in the lit box;
  - **Month 11** (冬月) in the middle;
  - "My month · Zi Wei Dou Shu" at the top.
- The 禄 and 忌 tags stay, since their English names are written beside them.
- **Long names** like "Inner life" or "Leap month 11" shrink to fit.
- **In 中文** there's no tick and nothing changes.
- New wording keys: `app.share.zw_cn`, `zw_cn_note`, `zw_label_plain`, `zw_month_short`, `zw_month_short_leap`. No migration, nothing to set.

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**.

**Check afterwards:**
1. In English, open **Chart**, then **Share this month**.
2. Untick **Chinese names**. The preview should say "Career" and "Month 11".

## 71. Three ways to read, Part C (paid Oracle readings)

> **Why:** spec `docs/spec/2026-12-20-three-ways-design.md` §7, §8, §11, §17, boards W6 and W9. Oracle readings can now be bought: an AI or a real reader reads Astro Oracle cards on their own, and AI can read a draw logged from the person's own oracle deck.

**How it works, in short**

- **Ask → Read with:** **Tarot · Oracle · Tarot + Oracle** (only the ways you offer). It replaces the old "Add a guidance card" switch: Tarot + Oracle is a tarot reading with guidance cards. Ask remembers the last choice; Today's switch isn't changed by it.
- **Oracle:** One card or Oracle three (Keep · Release · Embrace), at the **same price** as a tarot reading of the same spread (no new prices). The person always draws the cards; they are always upright. No guidance card.
- **Real readers:** "Any oracle reader" and readers with **I read oracle cards** on. Tarot-only readers are shown greyed. If no oracle reader is taking requests, only the AI reading is offered, and the payment is refused if tried.
- **The Desk:** an Oracle request names its spread, shows each card in its position with "Drawn by Alex · Astro Oracle · upright" and Astro's message.
- **Your own oracle deck:** Log a draw → Oracle now has **Who reads it: Myself · AI reading**, and the draw's page offers the AI reading. One card costs as One card, two or three as Three pairs. The AI reads only the card names and the person's own words.
- **Portal:** Orders shows "Oracle · One card" or "Oracle · Oracle three" and has a **Service** filter (Tarot · Oracle · Zi Wei). Assigning an Oracle request greys out tarot-only readers. The dashboard adds **Oracle readings** (and how many tarot readings had guidance cards), counts only.
- Emails say "Oracle card" or "Oracle three". Challenge this reading works on Oracle readings at the existing challenge price.
- Migration `0046_paid_oracle`: `oracle` allowed as a paid reading's service (the person always draws its cards), Ask's remembered way to read, and a guard so a paid Oracle reading never carries a guidance card.
- **New portal wording:** **Portal → Text → Three ways to read** (13 new lines) and **Text → Emails → Reading ready** (2 new lines), English and 中文.

**Before "merge":** nothing.

**After the merge (about 5 minutes, all in the browser):**

1. Wait until **Workers & Pages → astro-api** and **astro-admin** both show **Success** under Deployments.
2. **Portal → Text → Three ways to read**: read the new Ask, Desk and Log lines (they start "Ask:", "Desk:" and "Own oracle deck") in English and 中文; **Publish** any edits. Do the same for **Emails → Reading ready** ("Spread name: oracle card", "Spread name: Oracle three").
3. Oracle readings follow the switch you already have: **Portal → Site settings → Offer oracle readings**. With it off, Ask shows no Oracle; own oracle deck logs can still be read by AI.

**Check afterwards (in the app, signed in, with Offer oracle readings on):**

1. **Ask → Read with → Oracle → Oracle three → AI reading**: pay with a test card, draw three cards (Keep, Release, Embrace), and the reading arrives with the three oracle cards above it.
2. **Ask → Oracle → A real reader**: tarot-only readers are greyed with "Reads tarot only"; an oracle reader can be chosen.
3. **Journal → Log a draw → Oracle**: type two cards, choose **AI reading**, pay; the reading shows your two cards and their words.
4. **Portal → Orders → Service: Oracle** lists these readings.

**Workers Free:** no new requests. A paid Oracle reading seals one 52-card shuffle at payment, the same cost as the Oracle three draw already measured (1.7 ms median CPU).

## 72. Three ways to read, Part D (oracle cards on the landing site)

> **Why:** spec `docs/spec/2026-12-20-three-ways-design.md` §18. The landing site gets an Oracle cards page in English and Chinese, and Oracle becomes its own way on the home page.

**How it works, in short**

- New pages **astro.midnightpoetry.studio/oracle-cards/** and **/zh/oracle-cards/**, built like the Tarot and Guidance cards pages: what an oracle reading is, what's free, how it works and five questions.
- The menu, footer and "Also in Astro" links list **Tarot · Oracle cards · Guidance cards · Zi Wei Dou Shu**.
- The home page's ways section now has four steps (**Four ways to read**): on a computer, the picture turns from the Star into an oracle card, then the guidance card, then the Zi Wei chart.
- The guidance cards page and home step now say Theme, Advice **or Both**.
- The sitemap lists the new pages, and search engines that take IndexNow are told on the next landing deploy, as for the other pages. New share images for the page in both languages.
- **New portal wording:** **Portal → Text → Landing → Oracle cards page** (33 lines), **Three ways** (5 lines for the Oracle step, plus "Four ways to read"), and **Header** ("Menu: oracle cards"), English and 中文.

**Before "merge":** nothing. Merge Part C (#162) first: these notes are numbered after its §71.

**After the merge (about 5 minutes, all in the browser):**

1. Wait until the landing site's deployment (**Workers & Pages → astro-landing**) shows **Success**.
2. **Portal → Text → Landing → Oracle cards page**: read the 33 lines in English and 中文; edit and **Publish** anything you like. If you had published your own wording for "Three ways to read" or the Guidance card step, check those too, since your published words stay as they are.
3. Publishing landing wording rebuilds the landing site as before.

**Check afterwards:**

1. Open **astro.midnightpoetry.studio/oracle-cards/** and **/zh/oracle-cards/**: heading, table, questions, and links to the other three ways.
2. On the home page, scroll the ways section on a computer: Tarot, Oracle, Guidance card, Zi Wei Dou Shu, with the picture changing at each.
3. **astro.midnightpoetry.studio/sitemap.xml** lists both new pages.

**Workers Free:** nothing changes; the landing site is static pages.

## 73. Zi Wei: the chart matches the reference app

> **Why:** owner, 21 Dec: "exactly the same as how the online zi wei dou shu works", then "Build it". Evidence and plan: `claude/zi-wei-detailed-chart-plan.md` (seven reference charts read from the owner's app).

**What changes**

- **Brightness of all 28 main and helpful stars** now comes from Astro's own table (`packages/ziwei/src/brightness.ts`), not the engine's.
  - 左辅 右弼 天魁 天钺 禄存 天马 地空 地劫 show brightness for the first time.
  - Four main-star spots change: 太阳 酉 平, 太阴 酉 旺, 七杀 酉 旺, 天梁 巳 得.
- **辛-year births** (1961, 1971, 1981, 1991, 2001, 2011, 2021): 天魁 sits in 寅 and 天钺 in 午, as in the reference app. The moving 魁 and 钺 of a 辛 decade or year follow the same rule.
- **截空 and 旬空:** one of each, placed the way the reference app does (by the birth-year stem, and the first branch of the 旬 pair). 截路 and 空亡 are no longer shown.

**Charts already saved**

- The chart rules string gains `/ref-1`. Charts saved under the old string are still accepted everywhere.
- They are brought up to date whenever they're read: by the person, in Download my data and in paid readings. No engine runs on the server; it's a table lookup.
- The first time the person opens the Chart tab, the updated chart is stored. This doesn't count as a birth-details change: the dates and the change count stay the same.
- If a star moved or a brightness mark changed, the Chart tab shows a one-time note. Filling in a blank mark doesn't count.
- Readings already paid for keep the chart they were read from. The Desk shows those under the new rules too.

**New wording** (Site wording → Zi Wei chart): `app.chart.updated_moved`, `app.chart.updated_marks`, `app.chart.updated_ok`. One new star meaning: 截空 (`ziwei.gloss.minor_jie_kong.text`).

**Before "merge":** nothing. **After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. No migration, nothing to set.

**Check afterwards:**
1. Open **Chart → Detailed**. 左辅, 右弼, 禄存 and the other helpful stars now show a small brightness mark.
2. If you have a chart for someone born in a 辛 year, open it once: the note appears, then doesn't come back after **Got it** and a reload.

## 74. Zi Wei: star groups (星系), batch 1

> **Why:** owner, 21 Dec: "Build all", Part 2 of `claude/zi-wei-comprehensive-plan.md` (board R1).

- **A palace with two main stars is now read as one star group.** For example, 紫微 with 破军 in Travel gets its own meaning under "Your star group", in place of the two separate meanings.
- **An empty palace reads the stars it borrows from across the chart**, labelled as borrowed.
- **Batch 1** covers 紫府, 紫相, 紫杀, 紫破, 紫贪 and 机阴 in all 12 palaces: 72 texts in English and 72 in 中文. The other 18 pairs follow in batches 2–4. Until then those palaces show each star's own meaning, as before.
- **Editable later:** they're Zi Wei library keys `ziwei.pair.<pair>_<palace>.text`, which the portal can edit once its Zi Wei library page is built (with the admin rebuild, like the glosses in §64). Until then the wording ships in code.
- **New wording:** `app.chart.star_group` (`app.chart.star_group_borrowed` was dropped again in §77).

**After the merge (about 5 minutes):** wait until **astro-api** shows **Success**. No migration, nothing to set.

**Check afterwards:** open **Chart**, then tap a palace with two main stars (Detailed or Simple). "Your star group" shows the pair's meaning.

**Owner review (when convenient):** read the texts in the app (Chart → tap a palace with two main stars), and send Claude any wording to change.

## 75. Zi Wei: star groups, batch 2

> **Why:** Part 2 of `claude/zi-wei-comprehensive-plan.md`, after §74. Merge after #167.

Batch 2 adds 机巨, 机梁, 阳阴, 阳巨, 阳梁 and 武府 in all 12 palaces: 72 texts in English and 72 in 中文. No migration, nothing to set. Wait for **astro-api: Success** after the merge.

## 76. Zi Wei: star groups, batch 3

> **Why:** Part 2 of `claude/zi-wei-comprehensive-plan.md`, after §75. Merge after #168.

Batch 3 adds 武相, 武杀, 武破, 武贪, 同阴 and 同巨 in all 12 palaces: 72 texts in English and 72 in 中文. No migration, nothing to set.

## 77. Zi Wei: star groups, batch 4 (all 24 pairs done)

> **Why:** Part 2 of `claude/zi-wei-comprehensive-plan.md`, after §76. Merge after #169.

- **Batch 4** adds 同梁, 廉府, 廉相, 廉杀, 廉破 and 廉贪 in all 12 palaces. **All 24 pairs are now written**: 288 texts in English and 288 in 中文.
- **An empty palace now shows only the star group's meaning.** The line naming the borrowed stars repeated the line above it, so it's gone, along with the wording key `app.chart.star_group_borrowed`.
- No migration, nothing to set.

**Check afterwards:** on **Chart**, tap an empty palace. "Your star group" shows the meaning of the stars it borrows.

## 78. Zi Wei: patterns (格局)

> **Why:** owner, 21 Dec: "Build all", Part 3 of `claude/zi-wei-comprehensive-plan.md` (board R2). Merge after #170.

- **The Chart tab gains "Patterns in your chart · 格局"**, under the chart in both Simple and Detailed. It lists the classic patterns found in your chart, such as 紫府同宫, 府相朝垣, 机月同梁, 禄马交驰 or 命无正曜.
- **40 patterns:** 30 favourable and 10 "worth knowing". The rules follow 《紫微斗数全书》 and the common 格局 catalogues, and they're written in `packages/ziwei/src/patterns.ts`, with a comment wherever schools differ.
- **Strength:** a favourable pattern says "Holds in full", or "Softened by 火星 in 寅" when a harsh star (擎羊 陀罗 火星 铃星 地空 地劫) or 化忌 sits inside its palaces. "Worth knowing" patterns are written as what to watch and how to work with it, never as doom.
- **Tapping a pattern lights its palaces** on the chart, with a green ring, and brings the chart into view on a phone.
- **On average a chart has about 2 patterns; about 1 in 8 has none**, and then the section says that's common and nothing bad.
- **The words** (40 names and meanings, English and 中文) are Zi Wei library keys `ziwei.pattern.<key>.name` / `.text`, editable once the portal's Zi Wei library page is built.
- **New wording:** `app.chart.patterns_title`, `patterns_intro`, `patterns_none`, `pattern_favourable`, `pattern_worth`, `pattern_full`, `pattern_softened`, `pattern_how`.
- Everything is worked out in the browser from the saved chart. Nothing new is stored or sent, no migration, nothing to set.

**Check afterwards:** open **Chart** and scroll below the chart. Tap a pattern: its palaces get a green ring. Tap it again to clear.

## 79. Zi Wei: the whole chart, read together (命盘分析, free part)

> **Why:** owner, 21 Dec: "Build all", Part 4 of `claude/zi-wei-comprehensive-plan.md` (board R3), first half. Merge after #171. The paid "Whole chart" reading follows in its own PR.

- **The Chart tab gains "Your whole chart, read together · 命盘分析"**, under the chart and above Patterns:
  - **In a few lines:** the Life palace's opening line, where your body palace (身宫) sits, where your birth year's 禄 权 科 忌 land (palace and star), and the names of your patterns.
  - **Palace by palace:** all twelve palaces, 命宫 first, each read by its star group (borrowed from across the chart when empty). One line each; tap to read the rest.
- **Guests** (signed out) see the summary and three palaces (命宫, 官禄, 财帛), just above the existing "See all twelve palaces" sign-up card.
- It's built from the library texts already written (star groups, star-in-palace, patterns), in the browser. No AI, nothing stored or sent, no migration, nothing to set.
- **New wording:** `app.chart.full_title`, `full_summary`, `full_body`, `full_body_life`, `full_hua`, `full_patterns`, `full_palaces`, `full_open`, `full_borrowed`.

**Check afterwards:** open **Chart** and scroll below the chart. Tap a palace row: it opens to the full meaning. Signed out, build a chart: the summary and three palaces show above the sign-up card.

## 80. Zi Wei: the paid "Whole chart" reading (命盘总论)

> **Why:** owner, 21 Dec: "Build all", Part 4 of `claude/zi-wei-comprehensive-plan.md` (board R3), second half. Merge after #172.

- **A fourth Zi Wei reading, "Whole chart":** the twelve palaces read together, with the patterns and the birth year's transformations. Sold by AI (`ziwei_ai`) and by Zi Wei readers (`ziwei_reader`), like decade, year and question.
- **Hidden until you set a price.** Until then, the Ask screen shows the three readings as before, and nothing new appears on the Chart tab. Once a price is set:
  - the Ask screen gains **Whole chart** (four choices; two rows on a phone);
  - the Chart tab gains a **Go deeper** card under the full reading.
- **What the AI gets:** the chart as before, plus every palace's star-group text and each pattern with Astro's meaning. Never a name, birth date, time or place. Decade, year and question readings now also get the pattern names.
- **Length:** a whole-chart reading may run to 6,000 characters, for AI and for readers (the other Zi Wei readings stay at 4,000). Its palace in the reading's title is the Life palace.
- **Telegram** is unchanged: the partner bot sends prices for three readings only. It can be added once the bot sends a whole-chart price.
- **Database update (migration 0047):** widens two checks so a price and a reading can be "chart". It runs by itself in astro-api's build (§20).
- **New wording:** `app.chart.scope_chart`, `scope_chart_note`, `ask_name_chart`, `full_deeper_title`, `full_deeper_body`, `full_deeper`.

**After the merge:** wait for **astro-api** and **astro-admin** to show **Success**.

**To start selling (when you're ready):**
1. Portal → **Pricing** → Zi Wei AI readings → **Whole chart**: enter a price for SGD and USD, in test mode first, and **Save**. A suggestion: about 1.5× the year reading.
2. Optionally do the same under Zi Wei reader readings.
3. Check with a staff account in test mode: **Chart** → **Go deeper** → pay with a test card → the reading arrives.
4. Then set the live prices.

**Check afterwards:** before any price is set, **Chart → Ask** still shows three choices.

## 81. Zi Wei: year ahead (流年)

> **Why:** owner, 21 Dec: "Build all", Part 5 of `claude/zi-wei-comprehensive-plan.md` (board R4). Merge after #173.

- **New screen, Chart → "Your year ahead · 流年"** (`/chart/year`), free for accounts:
  - **Last year, this year, next year** (lunar years, e.g. 2026 丙午).
  - **The year runs through:** the palace this year's 流年命宫 falls on, its stars, a line about that palace for the year, and the ten-year period it sits in.
  - **The year's four transformations:** where 禄 权 科 忌 land on your birth chart, with Astro's line for each.
  - **Month by month:** twelve lunar months with the palace each runs through. Tap one to open that month's reading below.
  - **This year only, while year readings are on sale:** a link to the AI or reader year reading.
- **Signed out**, the screen shows the existing "See all twelve palaces" sign-up prompt.
- **New library lines:** 12 "the year runs through" lines in English and 中文 (`ziwei.year.<palace>.text`), with the same safety tests. 权 and 科 already had their lines.
- Worked out in the browser from the saved chart. Nothing stored or sent, no migration, nothing to set.
- **New wording:** `app.chart.year_open`, `year_open_body`, `year_meta`, `year_eyebrow`, `year_title`, `year_pick`, `year_runs`, `year_decade`, `year_four`, `year_on`, `year_months`, `year_months_hint`, `year_month_aria`, `year_deeper`, `year_deeper_btn`.

**Check afterwards:** **Chart** → **Your year ahead** → switch to next year → tap a month: that month's reading opens.

## 82. Zi Wei: charts you keep for family and friends

> **Why:** owner, 21 Dec: "Build all", Part 6 of `claude/zi-wei-comprehensive-plan.md` (board R5). Merge after #175.

- **Chart tab → "Charts you keep":** up to **5** charts for other people. Each has:
  - a **name or nickname**;
  - a **relationship** (partner, parent, child, sibling, friend, someone else);
  - a required tick: **"I have their permission to save their birth details here."**
- **What works on them, free:** their chart (Simple and Detailed), the full reading, patterns, this month's reading and their year ahead.
- **Not yet:** paid readings for someone else (a follow-up), sharing their month (off for kept charts), and readings written about them in the third person (the texts still say "you").
- **Privacy and security:**
  - Their birth details and chart are **sealed** under `ZIWEI_DATA_KEY`, bound to your account and the row, like your own chart.
  - Their **name is sealed separately** and is never stored with, or sent with, their chart.
  - The portal can't read either table.
- **Limits, kept by the database:**
  - at most 5 kept;
  - at most 10 adds in 30 days, so deleting and re-adding still counts;
  - details can be corrected for **24 hours** after adding, then only deleted and added again.
- **Download my data** includes them (`ziweiKept`). Deleting the account deletes them.
- **Database update (migration 0048):** two new tables (`ziwei_person`, `ziwei_person_add`) and a limits trigger. It runs by itself in astro-api's build (§20).

**After the merge:** wait for **astro-api** to show **Success**.

**Owner step: add this to the Privacy notice and republish it** (Portal → Text → Privacy notice):

> **Charts you keep for other people.** If you use Zi Wei Dou Shu, you can save up to five charts for family or friends. You can only save one after confirming that you have that person's permission. We store their birth details and chart encrypted, together with the name or nickname you give them, which is encrypted separately. Only you can see them. They are never shown to readers, sent to AI services or used for anything else. You can correct a chart's details within a day of saving it and delete it at any time. They are included when you download your data, and deleted with your account.

> **为他人保存的命盘。** 使用紫微斗数时，你最多可以为家人或朋友保存五张命盘。只有在你确认已取得对方同意后才能保存。我们会加密保存对方的出生资料和命盘，以及你为对方填写的名字或昵称（名字单独加密）。只有你看得到。这些资料不会提供给老师或 AI 服务，也不会用于其他用途。你可以在保存后一天内修改资料，并可随时删除。下载你的资料时会包含这些命盘；删除账户时会一并删除。

**Check afterwards:** **Chart** → **Charts you keep** → **Add someone**. Saving without the tick is refused. After saving, open the chart and its year ahead.

## 83. Zi Wei: together (合盘, free part)

> **Why:** owner, 21 Dec: "Build all", Part 7 of `claude/zi-wei-comprehensive-plan.md` (board R6), first half. Merge after #176. The paid "Together" AI reading follows in its own PR.

- **A kept chart's page gains "Together · 合盘"** (when you've saved your own chart):
  - **How you meet:** your palace for that relationship against their Life palace: 夫妻 for a partner, 父母 for a parent, 子女 for a child, 兄弟 for a sibling, 交友 for a friend or someone else.
  - **Your birth year in their chart, and theirs in yours:** where each person's 化禄 and 化忌 land in the other's chart, with a line for each.
  - **Where both charts shine:** palaces where both have a bright (庙/旺) main star.
- **Framing:** it describes how two charts meet, never whether a relationship will last. No scores; the safety tests refuse words like "soulmate", "compatibility", "break up" or "divorce" (and 分手, 离婚, 配对分数).
- **New library lines:** 化禄 and 化忌 landing in each palace of the other chart, 24 per language (`ziwei.together.<lu|ji>_<palace>.text`). An edit that drops `{who}` is ignored.
- Worked out in the browser. Nothing stored or sent, no migration, nothing to set.
- **New wording:** `app.chart.together_title`, `together_intro`, `together_your_palace`, `together_their_life`, `together_mine`, `together_theirs`, `together_shared`, `together_no_chart`, `together_empty`.

**Check afterwards:** **Chart** → open a kept chart → **Together**.

## 84. Zi Wei: the paid "Together" reading (合盘解读)

> **Why:** owner, 21 Dec: "Build all", Part 7 of `claude/zi-wei-comprehensive-plan.md` (board R6), second half. Merge after #177.

- **A fifth Zi Wei AI reading, "Together":** how your chart and a chart you keep meet, written and checked like the other AI readings (card held, charged on delivery). **AI only for now**: readers would need the Desk to show two charts.
- **Hidden until you set a price.** Then a kept chart's **Together** section shows **Get a Together reading**, which opens the reading form with Together as the only choice.
- **What the AI gets:**
  - both charts, the relationship (e.g. "parent"), and where each birth year's 化禄 and 化忌 land in the other chart;
  - never the other person's name or birth details, and never yours.
- **Extra rules** for the writer and the checker:
  - no claims about what the other person thinks or feels;
  - no scores or "compatibility";
  - nothing on whether it will last;
  - no advice to stay, leave, marry or separate.
- **Checkout** only accepts one of your own kept charts.
- **Length:** up to 6,000 characters, like the whole-chart reading.
- **Database update (migration 0049):** widens the scope and price checks for `pair`. It runs by itself in astro-api's build.

**To start selling (when ready):** Portal → **Pricing** → Zi Wei AI readings → **Together (two charts)**: set SGD and USD, test mode first, then live. Check with a staff account: open a kept chart → **Together** → **Get a Together reading**.

## 85. Professional reader: reading the spread and a take-away

> **Why:** owner, 22 Dec: "Build all and merge all", Part 1 of `claude/professional-reader-plan.md` (mockup boards 2–5).

- **"Reading the spread"** at the top of Three pairs, Oracle three and seasonal readings:
  - one story line (Three pairs: each Major's first keyword; Oracle three: Keep, Release, Embrace);
  - up to three notes from the cards themselves: the element that leads or is missing, many Majors, the Majors climbing or winding down, a repeated number, many reversed cards, court cards.
- **Each pair** in Three pairs gets one plain-words line on how its two elements get along (no jargon).
- **"Sit with this"** at the end of every free reading: one question per card. Oracle cards also get an affirmation. Signed-in people get **Write about this**, which jumps to the reading's note with the question as its hint. Nothing is saved unless they write.
- **Paid readings:**
  - the AI writer gets the same notes, each card's element and number, and adds a closing paragraph on the cards together;
  - checker 2 fails a reading that leaves it out or contradicts the notes (the usual rewrite and refund rules apply);
  - readers see the same notes on the Desk, marked "A starting point, not a script".
- **Wording** is editable in the portal: Text → "Reading the spread" and "Take-away". Each card's question is in Card library → "Question to sit with"; oracle cards also have "Affirmation". All drafted in English and Chinese.
- **No database change.** Nothing to do after merging; it deploys with the usual build.

## 86. Professional reader: the question coach and "How Astro reads"

> **Why:** owner, 22 Dec: "Build all and merge all", Part 2 of `claude/professional-reader-plan.md` (mockup boards 7 and 9). Merge after #179.

- **Question coach on Ask.** A question that asks for a yes or a no, asks when, or asks what someone else thinks or will do gets a gentle open suggestion under the box, with **Use this**. It never blocks: the person can keep their words and pay as before.
- **The AI writer is told the same** (writer, rewrite and "Challenge this reading"): no yes or no, no dates, nothing about what another person thinks. The crisis screen and refunds are unchanged.
- **"How Astro reads"** at `/how-we-read` in the app (guests too, English and Chinese): six rules (you decide, no fear, about you, not advice, private, checked) and how to ask a good question, with a link to findahelpline.com.
- **Linked from:** the Ask question hint, the foot of every free reading, the reader guidelines page, the reader offer, and the landing footer (About column).
- **Wording** in the portal: Text → "Ask" (coach lines), "How Astro reads", and Landing → Footer → "How Astro reads link".
- **No database change.** Rebuild the landing site as usual after merging so its footer shows the link.

## 87. Professional reader: today's focus

> **Why:** owner, 22 Dec: "Build all and merge all", Part 3 of `claude/professional-reader-plan.md` (mockup board 1). Owner's call: signed-in accounts only. Merge after #179 and Part 2.

- **Today's focus** on the free draw screens (one card, Three pairs, Oracle card of the day, Oracle three), for signed-in people only: **Self · Love · Work · Growth**, optional. Tapping the chosen one again clears it. Guests see no chips.
- **The reading shows it** ("For your work") and adds one line under the question to sit with ("Think of your work as you answer.").
- **Only the area is saved**, never anything typed. The database refuses a focus on a guest's reading.
- **Paid readings:** Ask already has the person's own question, so focus isn't asked for there. Free draws have no paid AI step today; if one is added, pass the focus to the writer as an area.
- **Wording** in the portal: Text → "Today's focus".
- **Database update (migration 0050):** adds `draw_session.focus`, with a check that only members' readings can have one. It runs by itself in astro-api's build.

## 88. Professional reader: card details

> **Why:** owner, 22 Dec: "Build all and merge all", Part 4 of `claude/professional-reader-plan.md` (mockup board 6). Merge after Part 3.

- **"Card details"**, folded away under each card's meaning (one card, each card in Three pairs under **Read both card meanings**, and seasonal spreads):
  - element;
  - number and its single-digit root, with a few words on it ("17 → 8 · strength and steady effort");
  - astrology: the traditional Golden Dawn sign or planet for Majors (modern planets for The Fool, The Hanged Man and Judgement), the decan for Twos to Tens ("Venus in Cancer");
  - courts: their element of the suit and role ("Fire of Water · action and movement").
- Labelled "By tradition (Golden Dawn)". Astro Marseille readings use Marseille numbers for Justice (VIII) and Strength (XI).
- **Paid readings** already get each card's element and number from Part 1; astrology is left out to keep prompts short (owner, 21 Dec).
- **Wording** in the portal: Text → "Card details" (labels, number words, court roles, planet and sign names).
- **No database change.**

## 89. Professional reader: more spreads, the Celtic Cross and reading upright

> **Why:** owner, 22 Dec: "Build all and merge all", Part 5 of `claude/professional-reader-plan.md` (mockup board 8). Merge after Part 4.

- **More spreads** on Today (signed in, in Tarot or Tarot + Oracle), one of each a day, drawn from the whole sealed deck:
  - **Situation · Action · Outcome** (3 cards);
  - **Mind · Body · Spirit** (3);
  - **Two paths** (5: you now, then each path and where it leads).
- Each reading shows its positions with a line for each, "Reading the spread", Card details, and a question to sit with. Verify, Journal, Share and today's focus work as for the other draws. No guidance card on these spreads.
- **Read with reversed cards** (Account → Preferences), on by default. Off:
  - every card shows and reads upright, in readings, Journal names and Patterns;
  - paid readings and readers read the cards upright too;
  - draws are still sealed with their orientations, so Verify checks them as before.
- **The Celtic Cross** (10 cards), on Ask for **AI readings only** (tarot, picked by the person, no guidance card). **Hidden until you set its price.** The writer reads the cross (cards 1–6), then the staff (7–10), then the cards together, up to 6,000 characters, with the same two checkers and refund rules. Readers don't get it (the database refuses it), and "Challenge this reading" is offered only if you price a challenge for it too.
- **Wording** in the portal: Text → "Spreads" and "Reading settings"; email → "Spread name: Celtic Cross".
- **Database update (migration 0051):** allows the three new spreads (members' daily draws only) and the Celtic Cross (paid AI tarot readings only), each by check; adds the Celtic Cross price option; adds `user.read_reversed` (default on). It runs by itself in astro-api's build.

**To sell the Celtic Cross (when ready):** Portal → **Pricing** → Astro AI reading → **Celtic Cross (AI only)**: set SGD and USD, test mode first, then live. Going live doesn't need it. Check with a staff account: Ask → Tarot → AI → **Celtic Cross**.

## 90. Numbers: the pattern methods, as on the owner's methods sheet

> **Why:** owner (22 Dec): "ensure the calculated values are accurate", then "build based on how professionals do". The arithmetic in §67 was right, but three methods didn't follow the owner's methods sheet. There's no one standard way to do these methods, so the sheet is the definition. Astro still starts from the person's own dates, never from draw results.

**What changed**

- **Three starting numbers**, in the order the sheet uses a draw's 1st, 2nd and 3rd prizes: the birth day and month (DDMM), the birth year (YYYY) and today's day and month (DDMM). Each gets a **+5 mirror** (each digit + 5, last digit kept), a **9-complement** (each digit from 9) and a **triangle heart**: the 4 digits folded to a triangle (6172 → 789 → 57 → 2), and the heart is the middle digit of row 2, both digits of row 3 and the tip (8572). The **12-digit triangle** folds the three in a row down to 4 digits (as before).
- **What was wrong before:** there was no triangle heart; the mirror and the "opposite" were taken from the 12-digit result, which the sheet never does; and the 12-digit result was called "today's heart". The old "birth number" is gone (it isn't on the sheet).
- **Points:** only numbers that change each day get them: the 12-digit triangle, and the mirror, complement and triangle heart of today's day and month (default 2 each). A pattern number now reaches someone's top 5 about 1 day in 9 (was 1 in 12). The birth ones are the same for life, so they're shown only in the portal. Today's three are the same for everyone on a date, as a draw's prizes are; the 12-digit triangle is the personal one.
- **Names, with nothing lost:** points saved or published as "Today's heart" are read as **12-digit triangle**, "Opposite" as **9-complement**; Mirror keeps its name; **Triangle heart** is new and reads as 2. A person's learning and the weekly counts carry over the same way (migration `0052_numbers_pattern_methods` renames the counts). Days already opened keep their numbers; a mark on such a day teaches a method only if that pick had a pattern bonus.
- **Portal → Numbers:** five points rows (12-digit triangle, +5 mirror of today, 9-complement of today, Triangle heart of today, Learning). **Preview** shows each starting number's triangle with its three numbers, then the 12-digit triangle, and where the numbers with points land in the live and draft top 5. **Pattern methods · last 4 weeks** has four rows.
- **What people see:** unchanged: "One of today's pattern numbers · +2" in that pick's reasons.

**Nothing to set.** Migration 0052 runs with astro-api.

## 91. Zi Wei: everything in English when EN is selected

> **Why:** owner, 23 Dec: "I need the Chinese wordings to be translated too when EN is selected." Chosen: English names in the chart, with the pinyin beside them in the palace sheet.

- **Chart switched to EN (Simple and Detailed):** no Chinese characters at all.
  - **Stars:** English names (Emperor, Treasury, Left Aide). The 38 minor stars get short new ones (Joy, Romance, Dragon Pool).
  - **Brightness:** Peak, Strong, Good…
  - **四化 chips:** A, P, R, F (Abundance, Power, Recognition, Friction), spelled out in the legend.
  - **Palaces:** English names.
  - **Branches:** zodiac animals (Horse).
  - **Stems:** Yang/Yin + element; just the element in tight spots ("Metal Horse").
  - **Spirits and 十神:** short English names (Seed, General, Peer); 小限 / 流年 become Limit / Years.
  - **Patterns:** their English names.
- **Detailed chart in English:** one star per line, since English doesn't fit the top-to-bottom columns. On a phone the cells show the animal alone (e.g. "Snake"), so palace names stay whole. 中文 is unchanged.
- **Palace sheet:** English with pinyin, e.g. "Emperor (Zi Wei)", "Joy (Tian Xi)". Readings use the same order ("Minister (Tian Xiang)").
- **Same rule on every Zi Wei screen:** the full reading, Patterns, year ahead, kept charts, Together, the month and daily readings, and the Ask screen.
- **English wording** in the app no longer contains Chinese, e.g. "Patterns in your chart · 格局" → "Patterns in your chart". New key: `app.chart.body_mark` ("Body").
- **English pattern and 四化 texts** no longer contain Chinese characters, e.g. "at 午" → "in the Horse branch". Pinyin stays where it helps, e.g. "Friction (Hua Ji)".
- **Paid AI readings in English:** the writer is told to use English names with pinyin and no Chinese characters, and the checker fails a reading that has any.
- **Guards:** tests fail if any English name, English library text or English app wording contains a Chinese character. The landing page keeps its 中文 link and festival names on purpose.
- Nothing to set, no migration.

**Check afterwards:** Chart → **EN** → Simple, then Detailed: no Chinese anywhere except the "中文" button. Tap a palace: stars read "Emperor (Zi Wei)".
