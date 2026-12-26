/* Hub reminders: shows push notifications and opens the right screen when one is tapped.
   Loaded into the app's service worker (see importScripts in vite.config.ts). */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }
  // The number on the app icon (tasks due today and overdue), when the server sends it.
  const badge =
    typeof data.badge === 'number' && self.navigator.setAppBadge
      ? (data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge()).catch(() => {})
      : Promise.resolve()
  // Every push must show a notification (iPhone stops delivering them otherwise).
  event.waitUntil(
    Promise.all([badge, self.registration.showNotification(data.title || 'Hub', {
      body: data.body || '',
      tag: data.tag || undefined,
      icon: 'pwa-192x192.png',
      badge: 'pwa-64x64.png',
      data: { url: typeof data.url === 'string' && data.url.startsWith('#') ? data.url : '#/' },
    })]),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash = (event.notification.data && event.notification.data.url) || '#/'
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((w) => w.url.startsWith(self.registration.scope))
      if (open) {
        await open.focus()
        open.postMessage({ type: 'hub-open', url: hash })
      } else {
        await self.clients.openWindow(self.registration.scope + hash)
      }
    })(),
  )
})
