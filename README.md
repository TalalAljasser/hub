# Hub

A personal hub that works offline: tasks, calendar, prayer times and ideas, with a Face ID / Touch ID / PIN lock.
It installs on iPhone and Mac as an app (a PWA) and keeps everything on the device.

## What's in it

- **Hub**: one home screen with a glimpse of everything: next prayer, what's on now or next, your top 3 tasks (tick them right there), the week ahead, your latest idea and a Whoop spot for v2. Add a task, event or idea from the box at the top. Tap any tile or shortcut to open that section over the hub
- **Tasks**: natural-language quick add (`essay due fri 5pm #school !high`, `gym every weekday 6am`), lists, priorities, repeating tasks, and Today, Upcoming, All and Done views
- **Calendar**: month grid and day view, repeating events (e.g. weekly classes), Hijri dates, and prayer times for each day
- **Ideas**: quick capture, #tags, pin, star, search, archive, and "make it a task"
- **Prayer**: today's and tomorrow's times with a countdown to the next one
- **Settings**: four colour themes (Clean, Warm, Forest, Bold) each with light and dark, prayer location and method (calculated on the device, so it works offline), app lock (PIN plus Face ID / Touch ID), backup export and restore, and storage protection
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

## Known limits

- No push reminders yet. iPhone web apps need a server to send notifications.
- The lock is a privacy screen; it doesn't encrypt the data on the device.

## Code map

- `src/db.ts`: on-device database (Dexie / IndexedDB), backup and restore
- `src/store.ts`: all create, update and delete actions
- `src/lib/parse.ts`: natural-language parsing for tasks and events (tests in `parse.test.ts`)
- `src/lib/dates.ts`: recurrence, Hijri dates, formatting
- `src/lib/prayer.ts`: prayer times (adhan library)
- `src/lib/lock.ts`: PIN hashing and Face ID / Touch ID via passkeys
- `src/pages/Hub.tsx`: the home screen; `src/components/Panel.tsx` opens sections over it
- `src/pages/*`: Tasks, Calendar, Ideas, Prayer, Settings
- `src/lib/palette.ts` + `src/index.css`: colour themes
