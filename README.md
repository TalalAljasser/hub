# Hub

Tasks, calendar, habits, money and the rest of life in one place. Hub works offline,
keeps your things on your device, and syncs between your devices only if you choose to.
It runs in any modern browser, installs on a phone or computer as an app (a PWA), and is
built to be wrapped as a native iOS and Android app.

The first time it opens, a short setup asks what you want: your name, where you live,
which extra sections to turn on (Faith, School), where your health numbers come from,
your music app, your currency and a look. Nothing optional is on until you choose it,
and everything can be changed later in **Settings → You**.

## Features

- **The hub**: one home screen. A **Now** card says what matters right now (the event
  you're in or the next one, a routine, an exam, your top task, or "free until…"), with a
  rain notice when it'll rain. Then a grid of section squares, each small, wide or large
  (choose, order and size them with **Edit hub**). Below it: today's timeline, goals, safe
  to spend, pinned countdowns, morning and evening routines, a streak, and a small
  celebration when the day's done. Colours can follow the time of day.
- **Tasks**: natural-language quick add (`dentist fri 5pm #health !high`,
  `gym every weekday 6am`, `remind 2d`, `~easy`), lists, priorities, repeating tasks, steps,
  projects, a board, goals, snooze, swipe actions and a low-energy view.
- **Calendar**: month, week and day views; drag to move or resize; events over midnight or
  several days; repeating events, calendar links and two-way Google Calendar.
- **Email**: Gmail and Outlook in one inbox: read, archive, delete, reply and send, and turn
  an email into a task.
- **Ideas**: quick capture, #tags, pin, star, search, archive and "make it a task".
- **Health**: today's plan (bedtime, water, meals), habits, food with calorie and protein
  goals, workouts (your split, records, progress charts, rest timer, plate calculator),
  body numbers from Apple Health, and Whoop.
- **Money**: quick add ("coffee 4.50"), spending by category and month, budgets,
  subscriptions, **safe to spend**, savings goals, IOUs, a second currency, a monthly
  report, receipts by photo and bank-statement CSV import.
- **Life**: journal and mood, lists, people (birthdays, gift ideas, keep-in-touch nudges),
  trips (flights in local time, a day-by-day plan, packing list), parcels, things to watch
  and read, an encrypted vault, insights, renewals, and live public transport (London's
  TfL for now).
- **Faith** (optional; Islam for now, more faiths are coming): prayer times, a prayer log,
  a Quran reader, the Islamic calendar and sunnah fasts, a zakat calculator, mosques nearby,
  Qibla, adhkar, tasbih and fasting.
- **School** (optional): courses and class times, exams with a revision planner, grades and
  a GPA goal, leave-by alerts and a study timer.
- **Claude in Hub** (with the Hub server): ask anything about your own data, brain dump,
  turn a photo into events and tasks, plan your day, a weekly review and email help.
  It runs on your own Claude API key, added in Settings. Nothing is saved until you confirm.
- **Search and shortcuts**: ⌘K searches everything and runs commands; single-key shortcuts
  on a keyboard; long-press the app icon for Ask and New task.
- **Reminders** (with the Hub server): push notifications even with Hub closed, for tasks,
  events, a morning summary, exams, bedtime, birthdays, trips, rain and more.
- **Settings**: four colour themes, each light and dark; haptics; an app lock (PIN plus
  Face ID / Touch ID); backup export and restore; one location for weather, rain and prayer
  times.

## Privacy

- Everything is stored on your device first, so the app opens and works with no internet.
- Sync is optional: sign in with an email address and a one-time code to keep your devices
  the same. Only your account can read what you sync.
- No adverts, no tracking, no analytics.
- Weather and place search send only a rounded location, or the name you type, to
  Open-Meteo. AI features send what you ask about to Claude, only when you use them.
- The full policy is `public/privacy.html`; the terms of use are `public/terms.html`.
  Setup asks people to agree to both (and to confirm they're 13 or older).

## Running it

You need Node.js 22 or newer.

```bash
npm ci            # install dependencies
cp .env.example .env   # optional: sync, the server, your own links
npm run dev       # development server with live reload, at http://localhost:5173
npm test          # the tests
npm run build     # type-check and build the app into dist/
npm run preview   # serve the production build (offline mode works here)
npm run lint      # oxlint
```

With an empty `.env`, Hub runs entirely on the device: no sync, and the features that need
the server say so calmly. See `.env.example` for what each setting does.

- **Sync** uses [Dexie Cloud](https://dexie.org/cloud/): set `VITE_DEXIE_CLOUD_URL`.
- **The Hub server** (`server/`, a Cloudflare Worker) adds reminders, email, AI, Siri,
  calendar links and Whoop: set `VITE_PUSH_URL` and `VITE_VAPID_PUBLIC_KEY`.
- **Links**: `VITE_APP_URL`, `VITE_SUPPORT_EMAIL`, and optionally your own
  `VITE_PRIVACY_URL`, `VITE_TERMS_URL` and `VITE_SUPPORT_URL` (`src/config.ts`).

Publishing, sync and server setup: [docs/OPERATIONS.md](docs/OPERATIONS.md).
Wrapping it as a native app: [docs/NATIVE.md](docs/NATIVE.md).

## Known limits

- Email shows the newest inbox emails per account (more with Older emails); no folders,
  search or attachments yet.
- Bank statements are imported as CSV.
- The app lock is a privacy screen; it doesn't encrypt the data on the device. The Vault in
  Life is encrypted with its own passphrase, which can't be recovered if forgotten.
- Calendar-link events are read-only in Hub (change them in the calendar they come from).
- Settings that sync (calendar links, playlists) are saved whole, so changing the same one
  on two devices before they sync keeps the last save.
- Hijri dates use the Umm al-Qura calendar and can differ by a day from local moon sighting.
- Faith covers Islam for now.

## Code map

- `src/config.ts`: the app's name and the addresses it links to
- `src/db.ts`: on-device database (Dexie / IndexedDB), backup and restore, and private ids
  for sync (`src/lib/privateId.ts`)
- `src/store.ts`: create, update and delete actions
- `src/lib/parse.ts`: natural-language parsing for tasks and events
- `src/lib/dates.ts`: recurrence, Hijri dates, formatting
- `src/lib/prefs.ts`: settings that sync between devices (`useSetting` in `lib/hooks.ts` is per device)
- `src/lib/profile.ts`: who's using Hub and what they turned on; `src/features/profile/`:
  which sections are on, the location (`useLocation.ts`), and the Settings → You cards
- `src/features/onboarding/`: first-run setup
- `src/pages/Hub.tsx`: the home screen; `src/hubTiles.tsx`: the hub grid; `src/pages/*`:
  one page per section; `src/features/<section>/`: each section's parts, logic (with tests)
  and its hub square (`tiles.tsx`)
- `src/lib/prayer.ts`: prayer times (adhan); `src/lib/weather.ts`: weather (Open-Meteo)
- `src/lib/lock.ts`: PIN hashing and Face ID / Touch ID via passkeys
- `src/lib/reminders.ts` and `src/lib/push.ts`: what to remind about, and keeping the
  server's list current; `public/push-sw.js` shows notifications
- `src/features/ai/` and `src/lib/ai.ts`: the Claude features
- `src/platform/`: the few things that differ in a native app (see `docs/NATIVE.md`)
- `server/`: the Hub server (Cloudflare Worker)
