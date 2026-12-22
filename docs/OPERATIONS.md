# Running your own Hub

How this copy of Hub is published, synced and served: the deployment and setup notes
for whoever runs it. The product itself is described in the [README](../README.md).

## Tools

Node.js can live in `~/.local/node` (no admin rights needed). Add it to your shell once:

```bash
echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

Then, in the project folder:

```bash
npm ci            # install exactly what package-lock.json says
npm run dev       # development server with live reload
npm test          # all the tests (vitest run)
npm run build     # type-check and build into dist/
npm run preview   # serve the production build (offline mode works here)
npm run deploy    # test, build and publish to GitHub Pages (scripts/deploy.sh)
```

## Configuration

Copy `.env.example` to `.env` and fill in what you use (sync, the server, links). Every
`VITE_` value is built into the app and readable by anyone, so nothing secret goes there.
`.env.local` overrides it while developing (for example to point at a local server);
`npm run deploy` refuses to run while it exists.

## Publishing (GitHub Pages)

`npm run deploy` runs the tests, builds with `BASE_PATH=/hub/` and force-pushes `dist/`
to the `gh-pages` branch of `origin`, so the app is served at
`https://<your-github-user>.github.io/hub/`. Set `VITE_APP_URL` to that address so the
legal pages and sign-in returns point at it.

To install on an iPhone: open the address in Safari, tap Share, then **Add to Home
Screen**. Installed copies update themselves after each deploy.

## Sync (Dexie Cloud)

Data syncs between devices through Dexie Cloud. The database URL is `VITE_DEXIE_CLOUD_URL`
in `.env`; people sign in from the app (first-run setup, or **Settings → Sync**) with an
email address and a one-time code. Per-device settings (the app lock, the calculation
method, the theme, the hub layout) stay on each device; where you live syncs with the profile.

Everyone who signs in shares the one Dexie Cloud database, so ids made from a name or a
date (settings such as `profile`, a day's journal `j-2026-12-10`, prayer, water, fasts,
Quran, Apple Health, weekly reviews, Google Calendar events and imported statement rows)
are **private ids** starting with `#` (`src/lib/privateId.ts`): Dexie Cloud keeps each
under the signed-in user, so two people's `#profile` never clash. Rows saved before this
keep their old ids until the app moves them (`moveToPrivateIds` in `src/db.ts`): straight
away on a device that isn't signed in, and after each sync on one that is (so another
device's moved rows arrive first and are merged with, newer wins). Until then the app finds
rows by either id, and restoring an old backup brings its rows back under the private ids.

- The admin key is in `dexie-cloud.key` (git-ignored; keep it private).
- Allow each address the app runs on: `npx dexie-cloud whitelist <origin>`, for example
  `https://<your-github-user>.github.io`, `http://localhost:4173` and `http://localhost:5173`.
  A native build also needs `capacitor://localhost` and `https://localhost` (see `docs/NATIVE.md`).

## The Hub server (`server/`)

Reminders, email, AI, Siri and the other connected features come from a small Cloudflare
Worker in `server/` (free plan). The app works without it: those features say calmly that
they aren't available.

### Setting it up (once)

1. `cd server && npm install`, then `npx wrangler login`.
2. Create the KV namespace (`npx wrangler kv namespace create HUB`) and put its id in `wrangler.toml`.
3. Create the database (`npx wrangler d1 create hub`), put its `database_id` in
   `wrangler.toml`, then `npx wrangler d1 migrations apply hub --remote`.
4. Secrets (`npx wrangler secret put <NAME>`):
   - `VAPID_PRIVATE_JWK` (from `npm run vapid`, kept in the git-ignored `.vapid.json`)
   - `OWNER_SUB_SHA256` (SHA-256 hex of your Dexie Cloud user id: your AI runs on the
     server's key, with no rate limits)
   - `DEXIE_CLIENT_ID` and `DEXIE_CLIENT_SECRET` (from `dexie-cloud.key`; Delete account
     uses them to delete the person's sync account)
   - `AI_KEY_SECRET`: 32 random bytes, base64url, that people's own Claude API keys are
     encrypted with (`openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`). Changing it
     means everyone has to add their key again.
   - `ANTHROPIC_API_KEY`: your own Claude key, used only for your AI
   - the provider secrets below for each connection
5. `npx wrangler deploy`, then put the Worker's address in `.env` as `VITE_PUSH_URL` (and
   the VAPID public key as `VITE_VAPID_PUBLIC_KEY`) and publish the app.

### Who may use it

Anyone signed in to Hub's sync can use the server: the app proves who it is with its Dexie
Cloud sign-in token, which the server checks with Dexie Cloud. Everything is kept per user
(KV keys under `u:<their hash>:`, and devices, reminders, their Claude API key and the
morning brief in D1), and deleting an account (Settings → Sync & account) removes all of it.

- **AI runs on each person's own Claude API key.** They add it in Settings → Connections →
  AI (or wherever they first try AI). The server checks it with Anthropic, keeps it in D1
  (`ai_keys`) encrypted with `AI_KEY_SECRET` and sealed to their account, and uses it only
  for their own requests, the morning brief included. Anthropic bills them, not you. Only
  you use `ANTHROPIC_API_KEY`; without a key of their own, AI asks them to add one.
- **AI limits** (`wrangler.toml` `[vars]`; change them there and run `npx wrangler deploy`):
  `AI_DEVICE_PER_MINUTE` / `_PER_HOUR` per device, so a runaway loop can't run up anyone's
  bill, and `AI_PAUSED = "1"`, the off switch for everyone but you. What your own AI cost
  each month is in D1: `npx wrangler d1 execute hub --remote --command "SELECT * FROM ai_spend"`
  (millionths of a dollar).
- **Connections that need a provider's approval** (Gmail, Outlook, Google Calendar, Whoop,
  the bank) show "Coming soon" to everyone but you and testers until the provider approves
  Hub for public use. Then add it to `PUBLIC_PROVIDERS` (comma-separated: `gmail`,
  `outlook`, `gcal`, `whoop`, `bank`). Testers: the secret `TESTER_SUBS_SHA256`, their
  hashes comma-separated.
- **Crash reports**: people who turn them on (Settings → Privacy & data) send the error and
  the part of the app to `POST /crash`, which writes it to the Worker logs (`app crash`),
  without query strings, email addresses or long numbers. Nothing is stored.
- **Sign-ins are claimed**: a Whoop, email, Google Calendar or bank callback saves nothing.
  It keeps the provider's one-time code for 5 minutes under a fresh claim code and sends the
  browser back to the app, which claims it with its device sign-in (`POST /oauth/claim`); the
  server swaps the code for tokens only when that device's user started the sign-in. So a
  sign-in link passed to someone else can't put their account in your Hub (or yours in
  theirs). A Hub that comes back without a device sign-in drops the claim (`POST /oauth/drop`).
  The browser is only ever sent back to the app itself (`APP_URL`), or for the owner and testers, to an
  allowed `localhost` origin while developing.

### Reminders

The app works out the next two weeks of reminders and uploads them; a cron trigger sends
whatever is due each minute through Apple's or Google's push service. Any signed-in device
keeps the list current, so a task added on a laptop still rings on the phone. Prayer
reminders are worked out on, and sent to, each device separately. People turn them on in
**Settings → Reminders** (on iPhone, from the Home Screen app; needs iOS 16.4+).

Tests: `npm test` covers the schedule, the push encryption and keeping users apart
(`server/src/users.test.ts`). To run the app's reminder code against a local server, see
`server/test/app.integration.test.ts`.

### The server's other jobs

- **Siri inbox**: `POST /capture/<secret>` adds a line to an inbox; the app turns lines into
  tasks. The secret link is made in Settings → Siri (only its hash is stored).
- **Calendar links**: `GET /ical?url=` fetches a calendar file for the app (calendar sites
  don't allow web pages to read them). The app parses it with ical.js: Moodle deadlines
  become tasks, other calendars events.
- **Whoop**: OAuth sign-in and reading recovery, sleep, cycles and workouts (Whoop API v2).
  Needs a Whoop developer app with redirect URL `https://<worker>/whoop/callback` and the
  secrets `WHOOP_CLIENT_ID` and `WHOOP_CLIENT_SECRET`; until then Hub shows "not set up yet".
- **Email**: Google and Microsoft sign-in (OAuth, refresh tokens kept only on the Worker)
  and the Gmail API / Microsoft Graph to list, read, archive, delete, mark and send. Gmail
  needs a Google Cloud OAuth client (Gmail API on, app published to production) with
  redirect `https://<worker>/mail/google/callback` and the secrets `GOOGLE_CLIENT_ID` and
  `GOOGLE_CLIENT_SECRET`. Outlook needs an Entra app registration with redirect
  `https://<worker>/mail/microsoft/callback`, delegated `Mail.ReadWrite` and `Mail.Send`,
  the secrets `MS_CLIENT_ID` and `MS_CLIENT_SECRET`, and `MS_TENANT_ID` (the organisation's
  tenant for a single-tenant app, or `common`). If the organisation needs an admin to
  approve mail access, Hub says so and drafts open in Outlook to send there instead.
- **AI**: `POST /ai/draft` asks Claude to turn notes into an email or change one, returning
  `{to, subject, body}` as structured output; `POST /ai/run` serves the other AI features.
  Each person's requests run on their own Claude API key (`GET`/`PUT`/`DELETE /ai/key`,
  `server/src/aikeys.ts`); yours on `ANTHROPIC_API_KEY`. The instructions and models are
  the server's (`server/src/prompts.ts`); the app only names a feature and sends its data.
- Other users share the same developer apps: Gmail needs the Google app published (or them
  added as test users), Outlook only works for accounts `MS_TENANT_ID` allows (one
  organisation, unless it's `common`), and the bank link (Enable Banking restricted mode)
  only reaches the owner's own accounts.
- **Apple Pay auto-log**: an iPhone Shortcuts automation (trigger: Transaction) posts each
  tap as JSON `{merchant, amount, card}` to a secret link `https://<worker>/pay/<token>`,
  made in Money → Import. The app adds waiting payments to Money; a zero or missing amount
  is kept as "amount missing" to fill in.
- **Bank link (EU accounts only)**: Enable Banking's free tier covers EEA banks. Needs a
  production Enable Banking application (restricted mode, linked to your own accounts) with
  redirect URL `https://<worker>/bank/callback` and the secrets `EB_APP_ID` and
  `EB_PRIVATE_KEY` (the application's `.pem`). The app syncs booked transactions every 6
  hours, skips top-ups, exchanges, pocket moves and anything already imported or typed in,
  and reminds you 5 days before the bank's consent ends.
- **One-off reminders** for a device, e.g. the end of a focus session.
