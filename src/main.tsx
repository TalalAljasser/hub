import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { startPrivateIds } from './db'
import { startConnections } from './lib/connect'
import { startReminderSync } from './lib/push'
import './index.css'
import App from './App.tsx'
import { AppCrashed, ErrorBoundary } from './components/ErrorBoundary'

// Cache the app for offline use, and switch to a new version as soon as one is downloaded.
registerSW({ immediate: true })

// Rows saved before private ids, with ids made from names and dates, move to private ids (see lib/privateId.ts).
void startPrivateIds().catch((e: unknown) => console.warn('Private ids:', e))

// Keep push reminders up to date (only does anything once reminders are on).
startReminderSync()
startConnections()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallback={(error) => <AppCrashed error={error} />}>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
