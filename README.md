# Hub

A personal all-in-one hub that works offline: tasks, calendar, faith, school, health, money and life admin, with a Face ID / Touch ID / PIN lock.
It installs on iPhone and Mac as an app (a PWA) and keeps everything on the device.

## What's in it

- **Hub**: one home screen, a grid of section squares (two across on a phone, four on a laptop), each a live glimpse; tap one to open it (Settings is the gear at the top, today's weather beside it). Faith (next prayer, Quran, iftar in Ramadan), Calendar (next event, the week), Tasks (tick them off right there), Email (unread and Write), School (study timer or next exam), Health (habit rings you can tap, Whoop recovery), Money (this month and the latest payment), Life (coming up, today's mood) and Ideas. Music playlists show as buttons under the grid. Choose and order the squares with **Edit hub** at the bottom (per device). Your location sets itself on first run (from your internet connection; change it in Settings). Quick add at the top; **search everything** with the magnifier or ⌘K; the app icon shows how many tasks are due
- **Tasks**: natural-language quick add (`essay due fri 5pm #school !high`, `gym every weekday 6am`), lists, priorities, repeating tasks, and Today, Upcoming, All and Done views
- **Calendar**: month grid and day view, repeating events (e.g. weekly classes), Hijri dates, prayer times for each day, plus events from calendar links (Outlook, Google, school)
- **Email**: Gmail and Outlook in one inbox (Outlook only where the organisation lets you approve apps; otherwise Outlook emails you write and polish in Hub open in Outlook to send): read, archive, delete, mark unread, turn an email into a task, reply and send from Hub. Write by typing or talking (the mic) a rough note, then **Write it properly** has Claude turn it into a finished email (who to, subject, body) and change it on request (shorter, more formal, friendlier, or anything you type). Drafts save as you go and sync; Send asks once more before it goes. Remote pictures stay blocked until you tap Show pictures
- **Ideas**: quick capture, #tags, pin, star, search, archive, and "make it a task"
- **Faith**: prayer times, Qibla compass, morning and evening adhkar and a tasbih, a Quran reading tracker (daily goal, khatma, streak), and fasting (Ramadan suhoor/iftar and days, make-up fasts)
- **School**: courses with weekly class times (they show in the calendar and get reminders), exams with countdowns, grades and GPA (4 or 5 scale), and a focus timer that notifies you when done. Moodle deadlines arrive as tasks through a calendar link
- **Health**: habits with streaks, a workout log with your split (sets, reps, weights, last time's numbers), and Whoop recovery, sleep, strain and workouts. Whoop's API is read-only, so workouts are logged in Hub and matched to Whoop's
- **Money**: quick add ("coffee 18"), spending by category and month, budgets, subscriptions with renewal reminders, Apple Pay auto-log (every Wallet card tap lands in Money), and bank-statement CSV import. Edit, delete or "don't count" any transaction, one at a time or several at once
- **Life**: a journal with mood and "on this day", lists (grocery, packing, watch, read), people with birthdays and gift ideas, and renewals for ID, passport, licence, car insurance and service
- **Reminders**: push notifications even with Hub closed: tasks, events, a morning summary, exams, renewals, expiring documents, birthdays, bedtime, and (per device) prayer times and suhoor in Ramadan. Times are set in **Settings → Reminder times**
- **Quick add** also has **Email**: say or type what the email should say and it opens as a draft
- **Siri**: "Hey Siri, add to Hub" through an Apple Shortcut and the Hub server (Settings → Siri)
- **Settings**: four colour themes each with light and dark, prayer location and method (calculated on the device, so it works offline), app lock (PIN plus Face ID / Touch ID), backup export and restore, storage protection, calendar links, music playlists
- **Offline**: the whole app is cached; data lives in IndexedDB; new versions install on their own

## Running it

Node.js lives in `~/.local/node`. Add it to your shell once:

```bash
echo 'export PATH="$HOME/.local/node/bin:$PATH"' >> ~/.zshrc && source ~/.zshrc
```

Then, inside this folder:

```bash
npm run dev       # development server with live reload
npm test          # quick-add and recurrence tests (vitest run)
npm run build     # production build in dist/
npm run preview   # serve the production build (offline mode works here)
npm run deploy    # test, build and publish to https://talalaljasser.github.io/hub/
```

## Getting it on your iPhone

Hub is published at **https://talalaljasser.github.io/hub/** (GitHub Pages, `gh-pages` branch).
Open it in Safari, tap Share, then **Add to Home Screen**. Installed copies update themselves after each `npm run deploy`.

## Sync

Tasks, lists, events and ideas sync between devices through Dexie Cloud (`https://zhiam2td0.dexie.cloud`,
set in `.env`). Sign in from **Settings → Sync** on each device. Prayer location, app lock and theme stay per device.
The admin key is in `dexie-cloud.key` (git-ignored; keep it private). Allowed addresses:
`https://talalaljasser.github.io`, `http://localhost:4173`, `http://localhost:5173`
(add more with `npx dexie-cloud whitelist <origin>`).

## Reminders

Notifications come from a small Cloudflare Worker in `server/` (free plan). The app works out the next
two weeks of reminders and uploads them; a cron trigger sends whatever is due each minute through Apple's
or Google's push service. Any signed-in device keeps the list current, so a task added on the laptop still
rings on the phone. Prayer reminders are worked out on, and sent to, each device separately.

- Turn them on from **Settings → Reminders** (on iPhone, from the Home Screen app; needs iOS 16.4+).
- Only you, and people you let in, can register a device: the app proves who it is with its Dexie Cloud
  sign-in token. Anyone else gets the same refusal as always, and the app tells them the server isn't open to them.
- **Letting a friend in**: get the SHA-256 hex of their Dexie Cloud user id (for an email sign-in, the email
  shown in their Settings → Sync: `printf %s 'friend@example.com' | shasum -a 256`), then
  `cd server && npx wrangler secret put ALLOWED_SUBS_SHA256` and paste every friend's hash, comma-separated (it
  replaces the whole list; empty or unset means only you). No deploy needed. Taking someone off signs out all their
  devices and stops their links and reminders; what they stored stays under `u:<their hash>:` in KV.
- **Per user**: each user has their own devices, reminders, Siri inbox, Apple Pay and Apple Health links, Whoop,
  email, Google Calendar and bank sign-ins. Yours stay on the KV keys they always had; other users' go under
  `u:<their hash>:<key>`. Secret links and sign-ins (OAuth) are tied to whoever made them, and the cron sends each
  user's reminders to their own devices only.
- Server setup (once): `cd server && npm install`, `npx wrangler login`, create the KV namespace
  (`npx wrangler kv namespace create HUB`, put its id in `wrangler.toml`), then set the secrets
  `VAPID_PRIVATE_JWK` (from `npm run vapid`, kept in the git-ignored `.vapid.json`) and
  `OWNER_SUB_SHA256` (SHA-256 hex of your Dexie Cloud user id), and run `npx wrangler deploy`.
  Put the Worker's address in `.env` as `VITE_PUSH_URL` and publish the app.
- Tests: `npm test` covers the schedule, the push encryption and keeping users apart (`server/src/users.test.ts`).
  To run the app's reminder code against a local server, see `server/test/app.integration.test.ts`.

## The Hub server's other jobs

The same Worker also:

- **Siri inbox**: `POST /capture/<secret>` adds a line to an inbox; the app turns lines into tasks. The secret
  link is made in Settings → Siri (only its hash is stored).
- **Calendar links**: `GET /ical?url=` fetches a calendar file for the app (calendar sites don't allow web
  pages to read them). The app parses it with ical.js: Moodle deadlines become tasks, other calendars events.
- **Whoop**: OAuth sign-in and reading recovery, sleep, cycles and workouts (Whoop API v2). Needs a Whoop
  developer app with redirect URL `https://<worker>/whoop/callback` and the secrets `WHOOP_CLIENT_ID` and
  `WHOOP_CLIENT_SECRET`; until then Hub shows "not set up yet".
- **Email**: Google and Microsoft sign-in (OAuth, refresh tokens kept only on the Worker) and the Gmail API /
  Microsoft Graph to list, read, archive, delete, mark and send. Gmail needs a Google Cloud OAuth client (Gmail API on,
  app published to production) with redirect `https://<worker>/mail/google/callback` and the secrets `GOOGLE_CLIENT_ID`
  and `GOOGLE_CLIENT_SECRET`. Outlook needs an Entra app registration with redirect `https://<worker>/mail/microsoft/callback`,
  delegated `Mail.ReadWrite` and `Mail.Send`, the secrets `MS_CLIENT_ID` and `MS_CLIENT_SECRET`, and `MS_TENANT_ID` (the
  organisation's tenant for a single-tenant app, or `common`). If the organisation needs an admin to approve mail access,
  Hub says so and drafts open in Outlook to send there instead.
- **AI writing**: `POST /ai/draft` asks Claude (`claude-opus-5-5`, with server-side fallbacks on) to turn notes into an
  email or change one, returning `{to, subject, body}` as structured output; `POST /ai/run` serves the other AI features.
  Needs the secret `ANTHROPIC_API_KEY`. Everyone's AI runs on that key, so users other than you get `AI_DAILY_LIMIT`
  Claude requests a day (UTC; in `wrangler.toml`'s `[vars]`, 40 when unset) and then a polite 429; you're never limited.
- Friends use the same developer apps: Gmail needs the Google app published (or them added as test users), Outlook
  only works for accounts `MS_TENANT_ID` allows (one organisation, unless it's `common`), and the bank link (Enable Banking restricted mode) only
  reaches your own accounts.
- **Apple Pay auto-log**: an iPhone Shortcuts automation (trigger: Transaction) posts each tap as JSON
  `{merchant, amount, card}` to a secret link `https://<worker>/pay/<token>`, made in Money → Import. The app
  adds waiting payments to Money; a zero or missing amount is kept as "amount missing" to fill in.
- **Bank link (Revolut EU accounts only)**: Enable Banking's free tier covers EEA banks, not the UK. Needs a production Enable Banking
  application (restricted mode, linked to your own accounts) with redirect URL `https://<worker>/bank/callback`
  and the secrets `EB_APP_ID` and `EB_PRIVATE_KEY` (the application's `.pem`). The app syncs booked transactions
  every 6 hours, skips top-ups, exchanges, pocket moves and anything already imported or typed in, and reminds
  you 5 days before the bank's consent ends.
- **One-off reminders** for a device, e.g. the end of a focus session.

## Known limits

- Email shows the newest 20 inbox emails per account (more with Older emails); no folders, search or attachments yet.
- Banks: Revolut / bank statements are imported as CSV for now; a live bank connection needs an open-banking provider for your country.
- The lock is a privacy screen; it doesn't encrypt the data on the device.
- Monthly repeating tasks due on the 29th–31st move to the last day of a shorter month and stay there.
- Events end on the day they start: "dinner 7pm-1am" runs to midnight.
- Calendar-link events are read-only in Hub (change them in the calendar they come from), and all-day ones that span several days show on their first day only.
- Settings that sync (calendar links, playlists, hub layout) are saved whole, so changing the same one on two devices before they sync keeps the last save.
- Archiving a course removes its class times; add them again after unarchiving.

## Code map

- `src/db.ts`: on-device database (Dexie / IndexedDB), backup and restore
- `src/store.ts`: all create, update and delete actions
- `src/lib/parse.ts`: natural-language parsing for tasks and events (tests in `parse.test.ts`)
- `src/lib/dates.ts`: recurrence, Hijri dates, formatting
- `src/lib/prayer.ts`: prayer times (adhan library)
- `src/lib/lock.ts`: PIN hashing and Face ID / Touch ID via passkeys
- `src/pages/Hub.tsx`: the home screen; `src/hubTiles.tsx`: which squares the hub grid shows and the Edit hub sheet; `src/components/Square.tsx` draws a square; `src/components/Panel.tsx` opens sections over it
- `src/pages/*`: one page per section; `src/features/<section>/`: each section's parts, logic (with tests) and its hub square (`tiles.tsx`)
- `src/sections.tsx`: the section list (icons, colours); `src/components/Search.tsx`: search everything
- `src/lib/prefs.ts`: settings that sync between devices (`useSetting` in `lib/hooks.ts` is per device)
- `src/lib/connect.ts`: Siri inbox, calendar links (`lib/feeds.ts`) and the app icon badge; `src/lib/weather.ts`; `src/lib/whoop.ts`; `src/lib/bank.ts`
- `src/lib/mail.ts`: inbox, drafts, sending, Write it properly, dictation; `server/src/mail.ts` (Gmail / Graph) and `server/src/ai.ts` (Claude) on the Worker
- `src/lib/palette.ts` + `src/index.css`: colour themes
- `src/lib/reminders.ts`: what to remind about and when; `src/lib/push.ts`: turning reminders on and keeping the server's list current; `public/push-sw.js`: shows notifications
- `server/`: the reminder server (Cloudflare Worker); `server/src/webpush.ts` does Web Push encryption and VAPID with WebCrypto
