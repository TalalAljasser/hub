import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { startPrivateIds } from './db'
import { startConnections } from './lib/connect'
import { installCrashReports } from './lib/crash'
import { startReminderSync } from './lib/push'
import { startAfterSignIn } from './features/connect/signin'
import { DIR, LANG, loadCatalogue, t } from './i18n'
import './index.css'
import App from './App.tsx'
import { AppCrashed, ErrorBoundary } from './components/ErrorBoundary'

// Cache the app for offline use, and switch to a new version as soon as one is downloaded.
registerSW({ immediate: true })

// Rows saved before private ids, with ids made from names and dates, move to private ids (see lib/privateId.ts).
void startPrivateIds().catch((e: unknown) => console.warn('Private ids:', e))

const root = createRoot(document.getElementById('root')!)

// The language (index.html set it before the first paint too) and, for Arabic, its text.
document.documentElement.lang = LANG
document.documentElement.dir = DIR

// Back from connecting Whoop, email, Google Calendar or the bank: claim it first (features/connect/signin.ts).
const start = () => startAfterSignIn(
  () => {
    // Keep push reminders up to date (only does anything once reminders are on).
    startReminderSync()
    startConnections()
    root.render(
      <StrictMode>
        <ErrorBoundary fallback={(error) => <AppCrashed error={error} />}>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    )
  },
  () => root.render(<p className="grid min-h-dvh place-items-center text-sm text-slate-500 dark:text-slate-400">{t('Finishing connecting…')}</p>),
)

installCrashReports()
// Without its catalogue (offline on a first Arabic visit), the app still opens, in English.
void loadCatalogue()
  .catch((e: unknown) => console.warn('Language:', e))
  .finally(start)
