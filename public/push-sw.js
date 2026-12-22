/* Push notifications for reminders (loaded into the service worker, see vite.config.ts).
   The server (supabase/functions/send-reminders) sends { title, body, tag, url }. */

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: event.data ? event.data.text() : 'Reminder' }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'My Notes', {
      body: data.body || 'Reminder',
      // Same tag as the notification the open app shows, so the two never double up.
      tag: data.tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      data: { url: data.url || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin)
      if (open) {
        // The app opens the item itself (no reload, nothing typed is lost).
        open.postMessage({ type: 'open-url', url: new URL(url).pathname })
        return open.focus()
      }
      return self.clients.openWindow(url)
    })(),
  )
})
