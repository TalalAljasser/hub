import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { startReminderSync } from './lib/push'
import './index.css'
import App from './App.tsx'

// Cache the app for offline use, and switch to a new version as soon as one is downloaded.
registerSW({ immediate: true })

// Keep push reminders up to date (only does anything once reminders are on).
startReminderSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
