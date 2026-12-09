import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { startConnections } from './lib/connect'
import { startReminderSync } from './lib/push'
import { startAfterSignIn } from './features/connect/signin'
import './index.css'
import App from './App.tsx'
import { AppCrashed, ErrorBoundary } from './components/ErrorBoundary'

// Cache the app for offline use, and switch to a new version as soon as one is downloaded.
registerSW({ immediate: true })

const root = createRoot(document.getElementById('root')!)

// Back from connecting Whoop, email, Google Calendar or the bank: claim it first (features/connect/signin.ts).
startAfterSignIn(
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
  () => root.render(<p className="grid min-h-dvh place-items-center text-sm text-slate-500 dark:text-slate-400">Finishing connecting…</p>),
)
