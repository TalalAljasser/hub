# Hub as a native app (iOS and Android)

Hub is a web app (a PWA) today. This is the plan for wrapping the same code in a native
shell with [Capacitor](https://capacitorjs.com) later, so it can go in the App Store and
Google Play and use things the web can't: widgets, Live Activities, HealthKit, local
notifications, real haptics and Face ID.

Nothing here is built yet, and no Capacitor packages are installed. The app is already
shaped for it:

- **One device layer.** Everything that touches the device goes through `src/platform/`
  (`platform.haptic`, `share`, `copy`, `openExternal`, `notifications`, `storage`,
  `setBadge`, `installed`, `installHelp`). The web version is `src/platform/web.ts`. A
  native build adds `src/platform/native.ts` with the same `HubPlatform` shape and picks
  it in `src/platform/index.ts`. Features don't change.
- **Hash routes** (`#/tasks`, `#/calendar?d=…`), so deep links, notification taps and
  widget taps work from a local file with no server routing.
- **Offline first.** Data lives in IndexedDB (Dexie) on the device and syncs through
  Dexie Cloud, which works the same inside a native WebView.
- **Server features fail calmly.** Anything that needs the Hub server checks
  `useServerAccess()` (`src/features/profile/serverAccess.ts`) and shows one plain
  message when it isn't available, which also matters for App Review.

## 1. Wrapping the app

```bash
npm i @capacitor/core @capacitor/app
npm i -D @capacitor/cli
npx cap init Hub com.example.hub --web-dir dist     # use your own reverse-domain id
npm i @capacitor/ios @capacitor/android
npx cap add ios
npx cap add android
npm run build && npx cap sync                       # after every web build
npx cap open ios                                    # Xcode; npx cap open android for Android Studio
```

`capacitor.config.ts`:

```ts
import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.example.hub',
  appName: 'Hub',
  webDir: 'dist',
  // iOS serves from capacitor://localhost, Android from https://localhost.
  server: { androidScheme: 'https' },
  ios: { contentInset: 'never' },
}
export default config
```

Build notes:

- Build with the default base path (`BASE_PATH` unset, so `/`). The GitHub Pages build
  uses `/hub/`.
- Skip the service worker in the native build: the files are already on the device, and
  WKWebView only allows service workers for app-bound domains. In `src/main.tsx` wrap
  `registerSW(...)` in `if (platform.name === 'web')`.
- The safe-area utilities (`pt-safe`, `pb-safe`) already use `env(safe-area-inset-*)`,
  which works in the WebView with `viewport-fit=cover` (set in `index.html`).

### The native platform file

```ts
// src/platform/native.ts (sketch)
import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { Share } from '@capacitor/share'
import { Browser } from '@capacitor/browser'
import { Clipboard } from '@capacitor/clipboard'
import { LocalNotifications } from '@capacitor/local-notifications'
import { Badge } from '@capawesome/capacitor-badge'
import type { HubPlatform } from './types'

export const nativePlatform: HubPlatform = {
  name: Capacitor.getPlatform() as 'ios' | 'android',
  device: /* from @capacitor/device */ 'iphone',
  haptic: (kind = 'light') =>
    void (kind === 'light'
      ? Haptics.impact({ style: ImpactStyle.Light })
      : Haptics.notification({ type: kind === 'success' ? NotificationType.Success : NotificationType.Warning })),
  share: async (c) => (await Share.share({ title: c.title, text: c.text, url: c.url }), 'shared'),
  copy: async (text) => (await Clipboard.write({ string: text }), true),
  openExternal: (url) => void Browser.open({ url }),
  // notifications / storage / setBadge / installed (always true) / installHelp ('other')
}
```

and in `src/platform/index.ts`:

```ts
export const platform: HubPlatform = Capacitor.isNativePlatform() ? nativePlatform : webPlatform
```

Haptics on the web already honour the Settings switch (`localStorage 'hub-haptics'`); keep
that check in the native `haptic` too.

## 2. Which plugin does what

| Hub feature | Web today | Native |
| --- | --- | --- |
| Haptics | Vibration API, or the iOS switch trick (`src/lib/haptics.ts`) | `@capacitor/haptics` |
| Share sheet, copy | `navigator.share`, Clipboard API | `@capacitor/share`, `@capacitor/clipboard` |
| Opening playlists, maps, sign-in pages | `window.open` / links | `@capacitor/browser` for web pages; `@capacitor/app-launcher` to open Spotify / YouTube Music / Apple Music directly |
| Local notifications (focus timer end, prayer times, suhoor, bedtime) | Sent by the Hub server as Web Push | `@capacitor/local-notifications`: worked out and scheduled on the device, no server needed |
| Push (tasks added on another device, morning summary) | Web Push + VAPID from the Worker | `@capacitor/push-notifications` (APNs on iOS, FCM on Android) |
| App icon badge | Badging API | `@capawesome/capacitor-badge` (or the count in each push) |
| Persistent storage | `navigator.storage.persist()` | Not needed: app storage isn't cleared like browser storage |
| Face ID / Touch ID | WebAuthn passkey (`src/lib/lock.ts`) | A biometric plugin such as `@aparajita/capacitor-biometric-auth`; keep the PIN fallback. Add `NSFaceIDUsageDescription` |
| Location | `navigator.geolocation` + Open-Meteo search | `@capacitor/geolocation` (same search) |
| Apple Health | A Shortcut posting numbers | HealthKit through a plugin (for example `@perfood/capacitor-healthkit`); Health Connect on Android. Reads steps, sleep, weight, resting heart rate into `healthDays` with `source: 'apple'` |
| Home-screen widgets | None | WidgetKit extension (Swift) and an Android App Widget. The app writes a small JSON snapshot (next prayer, today's tasks, the Now card) to an App Group / SharedPreferences through a tiny custom plugin; the widget reads it and refreshes on a timeline. Tapping opens a hash route |
| Live Activities | None | ActivityKit (Swift) for the focus timer and the Now card (next event or prayer). Start/stop from the app through a custom plugin; update with APNs `liveactivity` pushes for changes made elsewhere |
| Siri | Shortcut + secret capture link | App Intents ("Add to Hub") that write straight into the app's database; the capture link can stay for other automations |
| Apple Pay auto-log | Shortcuts automation + secret pay link | Keep the automation. FinanceKit (iOS 17.4+) can read Wallet transactions but needs an Apple entitlement |
| Status bar, splash, keyboard | Meta tags | `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/keyboard` |
| Coming back from sign-in pages | The Worker redirects to the web address | `@capacitor/app` `appUrlOpen` with a Universal Link (see below) |

## 3. Sync, sign-in and the server

- **Dexie Cloud.** Allow the native origins: `npx dexie-cloud whitelist capacitor://localhost`
  and `npx dexie-cloud whitelist https://localhost`. Sign-in (email + one-time code) works in
  the WebView unchanged.
- **OAuth redirects** (Whoop, Google, Microsoft, the bank). Today the app sends
  `returnTo: location.origin + location.pathname` and the Worker redirects back there. In
  the native app, open the provider's page with `@capacitor/browser`, and have the Worker
  return to a Universal Link (iOS) / App Link (Android) such as
  `https://<your-domain>/auth/done?…`, which the app catches with `appUrlOpen`, closes the
  browser and reads the result. Needs the Associated Domains capability and an
  `apple-app-site-association` / `assetlinks.json` file on that domain. The Worker's
  `returnTo` check must accept it.
- **Push.** The Worker sends Web Push today. Native needs:
  - APNs (iOS): token-based auth with a `.p8` key (ES256 JWT, which WebCrypto in the Worker
    can sign), sending to `api.push.apple.com` over HTTP/2.
  - FCM (Android): the HTTP v1 API with a service account.
  - Device registration stores which kind of token a device has (`webpush`, `apns`, `fcm`).
  Reminders worked out on the device (prayer times, the focus timer, bedtime) can move to
  local notifications and leave the server.
- **CORS.** The Worker's allowed origins need `capacitor://localhost` and
  `https://localhost`.
- **Accounts.** The Worker keeps each user's things apart, and serves its owner and the
  people on its allow list (`ALLOWED_SUBS_SHA256`, see `docs/OPERATIONS.md`). An App Store
  app has to work for everyone, including the reviewer: open the server to every signed-in
  user (with fair limits), or make sure the app is complete without it (it is: those
  features say plainly that they aren't available on this account).

## 4. What the stores need

**Apple (App Store)**

- Apple Developer Program membership (yearly fee), an App ID, and the capabilities you use:
  Push Notifications, App Groups (widgets), HealthKit, Associated Domains, Siri.
- `Info.plist` reasons for each permission: `NSFaceIDUsageDescription`,
  `NSLocationWhenInUseUsageDescription`, `NSHealthShareUsageDescription`,
  `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription` (dictation).
- A privacy manifest (`PrivacyInfo.xcprivacy`) listing required-reason APIs (Capacitor
  ships one for its own code; add any your plugins need).
- App Privacy ("nutrition") labels. Honest answers for Hub: email address (sync sign-in,
  linked to you, not for tracking); user content (tasks, notes, journal; app
  functionality); health and fitness (if HealthKit is on); coarse location (weather and
  prayer times, not linked to you); no tracking, no advertising data.
- A public privacy policy URL: `public/privacy.html` is written for any user, and
  `src/config.ts` links it (and the terms of use) from first-run setup and Settings → About.
  Set `VITE_APP_URL` so a native build links to the live pages.
- In-app account deletion (guideline 5.1.1(v)), because sync creates an account: add
  "Delete my account" next to Sign out that erases the data and deletes the Dexie Cloud
  user.
- Review notes: a demo sync account (with a code the reviewer can get, or a demo mode),
  what needs the server, and the native features (widgets, notifications, HealthKit,
  Face ID), so it isn't judged a thin website wrapper (guideline 4.2).
- Sign in with Apple is not required while sync uses email codes (no third-party social
  sign-in).

**Google (Play Store)**

- A Play Console developer account (one-off fee), the Data safety form (same answers as
  above), a target API level that meets Play's current minimum, and an App Links
  `assetlinks.json` for sign-in returns.

## 5. Checklist

1. Open the Hub server to everyone who signs in, with fair limits (or confirm the app is
   complete without it), and add native origins to its CORS list.
2. Add Capacitor (section 1), build, `npx cap sync`, and run on a simulator and a real
   phone. Check sign-in, sync, offline use and the safe areas.
3. Write `src/platform/native.ts` and select it in `src/platform/index.ts`. Skip the
   service worker in native builds.
4. Swap features one at a time, each behind `platform.name !== 'web'`:
   haptics, share, external links → local notifications → Face ID → geolocation →
   HealthKit (replacing the Shortcut) → badge.
5. Push: APNs and FCM senders in the Worker; register native tokens.
6. Sign-in returns: Universal Links / App Links and `appUrlOpen`.
7. Widgets (WidgetKit + Android App Widget) from a JSON snapshot the app writes; then
   Live Activities for the focus timer and the Now card.
8. Siri App Intents.
9. Account deletion in Settings → Sync.
10. Icons and splash screens (`npx @capacitor/assets generate` from a 1024 px icon),
    permission texts, privacy manifest, privacy labels, Data safety.
11. TestFlight and an internal Play track with friends; then submit with review notes.
