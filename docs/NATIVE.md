# Hub as a native app (iOS and Android)

Hub is a web app (a PWA) today. This is the plan for wrapping the same code in a native
shell with [Capacitor](https://capacitorjs.com) later, so it can go in the App Store and
Google Play and use things the web can't: widgets, Live Activities, HealthKit, local
notifications, real haptics and Face ID.

Nothing here is built yet, and no Capacitor packages are installed. The web app is
finished first, so wrapping it is mostly the checklist in section 4. It's already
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
- **Server features fail calmly.** Anything that needs the Hub server shows one plain
  message when it isn't available (offline, no Claude API key added yet, a connection not
  open to the public yet), which also matters for App Review.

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
- **Accounts.** The server serves everyone who signs in, each under their own keys. AI
  runs on each person's own Claude API key, added in Settings (`docs/OPERATIONS.md`), so
  App Review needs a test account with a key already added. Connections that still need a
  provider's approval show "Coming soon" to the public.

## 4. iPhone release checklist

Only the iPhone app ships; Android can follow the same steps later. Tick these in order.

**Before you start (only you can do these)**
- [ ] The store name. "Hub" is almost certainly taken, so pick a name and set `VITE_APP_NAME`.
- [ ] The operator name and the support email, set as `VITE_OPERATOR_NAME` and `VITE_SUPPORT_EMAIL`. These show in the privacy policy, terms and support pages.
- [ ] Apple Developer Program membership ($99 a year), and an App ID such as `com.<you>.<app>`.
- [ ] Paid plans before real users arrive:
  - Dexie Cloud, once more than 3 people sync.
  - Cloudflare Workers Paid ($5 a month), for D1 and cron headroom.
  - Open-Meteo's commercial plan, because its free tier is for non-commercial use (`docs/THIRD-PARTY.md`).

**Wrap the app**
- [ ] Add Capacitor (section 1). Use `appId` from your App ID and `appName` from `VITE_APP_NAME`.
- [ ] Write `src/platform/native.ts` and select it in `src/platform/index.ts`. Skip the service worker in native builds.
- [ ] Generate the icons and splash screens: `node scripts/store-assets.mjs`, then `npx @capacitor/assets generate --ios`. That makes them from `assets/icon-only.png` (1024 px, no transparency) and `assets/splash.png` / `splash-dark.png`.
- [ ] Allow the native origin, then check sign-in, sync, offline use, safe areas, and English and Arabic (right to left):
  - Dexie Cloud: `npx dexie-cloud whitelist capacitor://localhost`
  - the Worker's CORS list
- [ ] Sign-in returns: a Universal Link plus `appUrlOpen` (section 3). The Worker's `returnTo` check must accept it.
- [ ] Push: an APNs sender in the Worker, with native tokens registered. Reminders worked out on the device can move to local notifications.
- [ ] Native features, each behind `platform.name !== 'web'`:
  - haptics, share and links
  - local notifications
  - Face ID
  - geolocation
  - HealthKit, replacing the Shortcut
  - the badge

  Widgets, Live Activities and Siri App Intents come after these. They also help with guideline 4.2, minimum functionality.

**Xcode project**
- [ ] Capabilities: Push Notifications, Associated Domains, plus HealthKit and App Groups if you use them.
- [ ] `Info.plist` usage texts, in English and in Arabic (`ar.lproj/InfoPlist.strings`):
  - `NSFaceIDUsageDescription`
  - `NSLocationWhenInUseUsageDescription`
  - `NSHealthShareUsageDescription` (with HealthKit)
  - `NSMicrophoneUsageDescription` and `NSSpeechRecognitionUsageDescription` (dictation)
  - `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription` (Snap and meal photos)
- [ ] `CFBundleLocalizations` lists `en` and `ar`, so the App Store shows Arabic as a supported language.
- [ ] A privacy manifest (`PrivacyInfo.xcprivacy`). Capacitor ships one for its own code; add the required-reason APIs your plugins use.

**App Store Connect**
- [ ] The listing, in English and Arabic: name, subtitle, description, keywords and screenshots. Screenshots are 6.9" and 6.5" iPhone, light and dark, with one Arabic set.
- [ ] Age rating: 13+ matches the terms. Nothing objectionable, so it will rate 4+, and the terms still require 13.
- [ ] Privacy policy URL `<your site>/privacy.html`, support URL `<your site>/support.html`, and terms at `/terms.html`. All three are built from `legal/`.
- [ ] App Privacy labels, answered honestly:
  - email address, for sign-in: linked to you, not tracking
  - user content: app functionality
  - health and fitness, if HealthKit is on
  - coarse location: weather and prayer times, not linked
  - photos only when you use Snap: not stored on the server
  - crash data, if crash reports are on: opt-in
  - no tracking and no advertising
- [ ] Account deletion is in Settings → Sync & account → Delete account (guideline 5.1.1(v)).
- [ ] Review notes:
  - a demo account the reviewer can sign in to (an email whose one-time codes you can read, or a demo mode)
  - what uses the server: AI, on a Claude API key the reviewer's test account already has
  - which connections say "Coming soon", and why: waiting on Google, Microsoft or Whoop approval
  - the native features
- [ ] Sign in with Apple is not required while sign-in uses email codes and no social sign-in.
- [ ] Encryption export: the app uses only standard HTTPS, so set `ITSAppUsesNonExemptEncryption` to `false`.
- [ ] TestFlight with friends first, then submit.

**Provider approvals (connections stay "Coming soon" until each is done)**
- [ ] Google Calendar: OAuth verification (sensitive scope).
- [ ] Gmail: OAuth verification (restricted scope) plus a yearly CASA security assessment.
- [ ] Microsoft (Outlook): publisher verification.
- [ ] Whoop: app review for production access.
- [ ] Bank: a contract with the bank-data provider (Enable Banking) for production.
