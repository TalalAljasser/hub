/**
 * The app's name and the addresses it links to, in one place. The VITE_ values come
 * from .env (see .env.example); every one of them ends up in the app, so none may be secret.
 */

import { LANG } from './i18n'

function env(name: string): string {
  const v = (import.meta.env as Record<string, unknown>)[name]
  return typeof v === 'string' ? v.trim() : ''
}

const noSlash = (url: string) => url.replace(/\/+$/, '')

/** Where the app's own files are served from: '/' locally, '/hub/' on GitHub Pages. */
const BASE = import.meta.env.BASE_URL || '/'

export const APP_NAME = 'Hub'

/**
 * Where the web app is published, e.g. https://example.com/hub (VITE_APP_URL), without
 * a trailing slash; otherwise wherever this copy was opened from ('' outside a browser).
 */
export const APP_URL = noSlash(env('VITE_APP_URL')) || (typeof location !== 'undefined' && /^https?:$/.test(location.protocol) ? noSlash(new URL(BASE, location.origin).href) : '')

/** The Hub server (server/, a Cloudflare Worker) for reminders, email, AI and more; '' = none. */
export const SERVER_URL = noSlash(env('VITE_PUSH_URL'))

/** The server's public key for push notifications (not a secret); '' = none. */
export const VAPID_PUBLIC_KEY = env('VITE_VAPID_PUBLIC_KEY')

/** The Dexie Cloud database that syncs between devices; '' = no sync. */
export const SYNC_URL = env('VITE_DEXIE_CLOUD_URL')

/** Who to write to for help; '' = no email address shown. */
export const SUPPORT_EMAIL = env('VITE_SUPPORT_EMAIL')

/**
 * A page that ships with the app (public/): at the published address when VITE_APP_URL
 * is set (so a native build links to the live page), otherwise next to the app.
 */
function page(file: string): string {
  const published = noSlash(env('VITE_APP_URL'))
  return published ? `${published}/${file}` : `${BASE}${file}`
}

// In Arabic, the Arabic versions of the pages (legal/ar/), unless a fixed address is set.
const legal = (file: string) => page(LANG === 'ar' ? `ar/${file}` : file)
export const PRIVACY_URL = env('VITE_PRIVACY_URL') || legal('privacy.html')
export const TERMS_URL = env('VITE_TERMS_URL') || legal('terms.html')
export const SUPPORT_URL = env('VITE_SUPPORT_URL') || legal('support.html')

/**
 * The version of the Terms of use and Privacy policy that first-run setup asks people to
 * agree to (saved in the profile). Change it when either changes in a way people should
 * agree to again.
 */
export const TERMS_VERSION = '2026-12-09'
