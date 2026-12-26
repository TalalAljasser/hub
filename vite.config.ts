/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'node:fs'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { legalPages } from './legal/vitePlugin.ts'

// '/' locally; '/hub/' when published to GitHub Pages (set by the deploy workflow).
const base = process.env.BASE_PATH ?? '/'
const version = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version

export default defineConfig(({ mode }) => ({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    tailwindcss(),
    // Privacy policy, terms of use and support pages (legal/), filled in from env.
    legalPages(loadEnv(mode, process.cwd(), 'VITE_')),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        id: base,
        name: 'Hub',
        short_name: 'Hub',
        description: 'Tasks, calendar, habits, money and the rest of life in one place. Works offline; your things stay on your devices.',
        lang: 'en',
        dir: 'ltr',
        // The light "Clean" theme's background; the app switches the bar colour to your theme once it opens.
        theme_color: '#F2F2F7',
        background_color: '#F2F2F7',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        // Phones in portrait, tablets and laptops any way round.
        orientation: 'any',
        start_url: base,
        scope: base,
        categories: ['productivity', 'lifestyle', 'utilities'],
        icons: [
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png', purpose: 'any' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Long-press the app icon. Hash routes, so they work offline and on any base path.
        shortcuts: [
          { name: 'New task', short_name: 'New task', description: 'Add a task', url: `${base}#/tasks?new=1`, icons: [{ src: 'shortcuts/new-task.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Calendar', short_name: 'Calendar', description: 'Open your calendar', url: `${base}#/calendar`, icons: [{ src: 'shortcuts/calendar.png', sizes: '96x96', type: 'image/png' }] },
          { name: 'Ask Hub', short_name: 'Ask Hub', description: 'Ask about your tasks, calendar and more', url: `${base}#/?ask=1`, icons: [{ src: 'shortcuts/ask.png', sizes: '96x96', type: 'image/png' }] },
        ],
      },
      workbox: {
        // Cache the whole app shell so it opens with no internet.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: `${base}index.html`,
        // New versions take over straight away (the page reloads into them).
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // Push notifications (reminders) are handled here.
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  server: { host: true },
  build: { chunkSizeWarningLimit: 800 },
  // Vitest's own default excludes, plus .claude/ (other worktrees of this repo: their tests aren't this copy's).
  // Blank addresses: tests must never reach the live sync service or server named in .env.
  test: {
    environment: 'node',
    exclude: ['**/node_modules/**', '**/.git/**', '.claude/**'],
    env: { VITE_DEXIE_CLOUD_URL: '', VITE_PUSH_URL: '', VITE_VAPID_PUBLIC_KEY: '' },
  },
}))
