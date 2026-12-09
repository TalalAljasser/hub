# Hub

A personal all-in-one hub that works offline: tasks, calendar, faith, school, health, money and life admin, with a Face ID / Touch ID / PIN lock.
It installs on iPhone and Mac as an app (a PWA) and keeps everything on the device.

## What's in it

- **Hub**: one home screen. The **Now** card at the top says what matters right now (the event you're in or the next one, the next prayer, a routine, an exam, your top task, or "free until…"); under it a morning brief from Claude and a rain notice when it'll rain. Then a grid of section squares, each small, wide or large (choose, order and size them with **Edit hub**, per device). Below the grid: today's timeline (events, prayers, timed tasks and free gaps), goals, safe to spend, and live transport in London. Pinned countdowns, morning and evening routines, a streak, and a small celebration when the day's done. Colours can follow the time of day (Settings → Feel)
- **Claude in Hub** (when the Hub server has a Claude key): **Ask** anything about your own data, **Brain dump** (say or type everything; Claude sorts it into tasks, events, ideas and emails to check), **Snap** (a photo of a poster, letter or timetable becomes events and tasks; a receipt becomes a payment), **Plan my day** (fits tasks into the free gaps), a **weekly review**, and email triage. Nothing is saved until you confirm
- **Search and shortcuts**: ⌘K searches everything and runs commands ("new task essay fri", "log coffee 3.50", "start focus 25", "go to money"); single keys when you're not typing (press ? for the list); long-press the app icon for Ask and New task
- **Tasks**: natural-language quick add (`essay due fri 5pm #school !high`, `gym every weekday 6am`, `remind 2d`, `~easy`), lists, priorities, repeating tasks, steps inside a task, projects (description, due date, links, GitHub activity), a board (to do, doing, done), goals that tasks count towards, snooze, swipe right for done and left to snooze, and a low-energy view
- **Calendar**: month, week and day views; drag events to move them or change their length; events that run past midnight or over several days; repeating events, Hijri dates, prayer times, calendar links, and two-way Google Calendar
- **Email**: Gmail and Outlook in one inbox (Outlook only where the organisation lets you approve apps; otherwise emails you write in Hub open in Outlook to send): read, archive, delete, mark unread, turn an email into a task, reply and send. **Write it properly** has Claude turn a rough note into a finished email. Claude can sort the inbox into Needs reply, FYI and Newsletters, and sum up a long email. Remote pictures stay blocked until you tap Show pictures
- **Ideas**: quick capture, #tags, pin, star, search, archive, swipe, and "make it a task"
- **Faith** (Islam for now; can be turned off): prayer times, a prayer log (on time, late, missed, made up) with a streak and a qada count, a Quran reader (Arabic text, translations, recitation, bookmarks, daily goal), the Islamic calendar with sunnah fasts, a zakat calculator with live gold and silver prices, mosques near you and Jumu'ah reminders, Qibla, adhkar, tasbih and fasting
- **School** (for students): courses with class times, exams with a revision planner, grades with "what do I need?" and a GPA goal, leave-by alerts with directions, and a study timer with weekly charts. Moodle deadlines arrive as tasks through a calendar link
- **Health**: Today (bedtime planned around Fajr or your wake time, a recovery coach from Whoop, water and meals), habits, food (water, meals with Claude's estimate from a photo, calorie and protein goals), workouts (your split, records, progress charts, rest timer, plate calculator), Body (steps, weight, resting heart rate and sleep from Apple Health through a Shortcut) and Whoop
- **Money**: quick add ("coffee 18"), spending by category and month, budgets, subscriptions, **safe to spend**, savings goals, IOUs, a second currency, a monthly report, Claude sorting payments into categories, Apple Pay auto-log (refunds count as money in), receipts by photo, and bank-statement CSV import
- **Life**: journal and mood, lists, people (birthdays, gift ideas, and keep-in-touch nudges with call and WhatsApp buttons), trips (flights in local time, a day-by-day plan, packing list, reminders), parcels, watch and read (films, TV, books, podcasts, games), an encrypted vault for notes, photos and PDFs, insights (how sleep, study and spending line up with your mood), renewals, and getting around (TfL, London only)
- **Reminders**: push notifications even with Hub closed: tasks (and early reminders), events, a morning summary, exams, leave-by, bedtime, renewals, birthdays, keeping in touch, trips and flights, rain, Islamic dates, Jumu'ah, zakat, and (per device) prayer times and suhoor in Ramadan. Times are in **Settings → Reminders**
- **Siri**: "Hey Siri, add to Hub" through an Apple Shortcut and the Hub server
- **For anyone**: a short welcome asks your name, where you live and what you want in Hub (faith, school, Whoop, Apple Health, your music app, your currency); sections you don't use disappear. Prayer times, weather and currency follow where you live
- **Settings**: four colour themes, each light and dark; haptics; app lock (PIN plus Face ID / Touch ID); backup export and restore; storage protection; calendar links; music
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

Everyone who signs in shares the one Dexie Cloud database, so ids made from a name or a date (settings such as
`profile`, a day's journal `j-2026-12-10`, prayer, water, fasts, Quran, Apple Health, weekly reviews, Google Calendar
events and imported statement rows) are **private ids** starting with `#` (`src/lib/privateId.ts`): Dexie Cloud keeps
each under the signed-in user, so two people's `#profile` never clash. Rows saved before this keep their old ids until
the app moves them (`moveToPrivateIds` in `src/db.ts`): straight away on a device that isn't signed in, and after each
sync on one that is (so another device's moved rows arrive first and are merged with, newer wins). Until then the app
finds rows by either id, and restoring an old backup brings its rows back under the private ids.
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
- **Sign-ins are claimed**: a Whoop, email, Google Calendar or bank callback saves nothing. It keeps the provider's
  one-time code for 5 minutes under a fresh claim code and sends the browser back to the app, which claims it with
  its device sign-in (`POST /oauth/claim`); the server swaps the code for tokens only when that device's user
  started the sign-in. So a sign-in link passed to someone else can't put their account in your Hub (or yours in
  theirs). A Hub that comes back without a device sign-in drops the claim (`POST /oauth/drop`). The browser is
  only ever sent back to the app itself (`APP_URL`), or for you, to an allowed `localhost` origin while developing.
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
- Banks: statements are imported as CSV; the live bank link (Enable Banking) only reaches the server owner's own accounts while the app is in restricted mode.
- The lock is a privacy screen; it doesn't encrypt the data on the device. The Vault in Life is encrypted with its own passphrase, which can't be recovered if forgotten.
- Calendar-link events are read-only in Hub (change them in the calendar they come from). Google Calendar events can be edited once calendar access is allowed.
- Settings that sync (calendar links, playlists, hub layout) are saved whole, so changing the same one on two devices before they sync keeps the last save.
- Archiving a course removes its class times; add them again after unarchiving.
- Hijri dates use the Umm al-Qura calendar and can differ by a day from local moon sighting.
- Claude features need the Hub server's Claude key; people the owner lets onto the server get a daily allowance (40 requests by default).
- Faith covers Islam for now.

## Code map

- `src/db.ts`: on-device database (Dexie / IndexedDB), backup and restore, and moving rows to private ids (`src/lib/privateId.ts`; tests in `src/privateIds.test.ts`)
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
- `src/features/hub/`: the Now card, timeline, hub cards (`cards.tsx`), sheets opened from anywhere (`sheetStore.ts`), ⌘K commands and shortcuts, countdowns, routines, streak
- `src/features/ai/` (`src/lib/ai.ts`, `server/src/ai.ts` `/ai/run`): Ask, Brain dump, Snap, Plan my day, the morning brief and weekly review
- `src/features/onboarding/` and `src/features/profile/`: first-run setup, the profile (`src/lib/profile.ts`), which sections are on, and whether this account can use the server
- `src/lib/reminderSources.ts` + `src/features/reminderSources.ts`: each feature adds its own reminders (leave-by, bedtime, trips, people, rain, faith dates)
- `src/platform/`: the few things that will differ in a native app (badge, haptics, share); see `docs/NATIVE.md`
- `server/src/users.ts`: who may use the server and which part of its store is theirs
