/* Loaded into the service worker (see vite.config.ts):
   - reminders pushed by the server (supabase/functions/send-reminders sends
     { title, body, tag, url, itemId, snooze }), with "10 min" / "Tomorrow" / "1 hour" buttons;
   - "Share → My Notes" on Android (the manifest's share_target posts to /share-target). */

// Browsers show as many buttons as they can (Chrome: 2), in this order.
const SNOOZE_ACTIONS = [
  { action: 'snooze-10', title: '10 min' },
  { action: 'snooze-tomorrow', title: 'Tomorrow' },
  { action: 'snooze-60', title: '1 hour' },
]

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
      data: { url: data.url || '/', itemId: data.itemId, snooze: data.snooze },
      actions: data.itemId ? SNOOZE_ACTIONS : [],
    }),
  )
})

/** When a snooze button moves the reminder to (local time, worked out on this device). */
function snoozeUntil(action) {
  const now = Date.now()
  if (action === 'snooze-10') return now + 10 * 60 * 1000
  if (action === 'snooze-60') return now + 60 * 60 * 1000
  const d = new Date(now)
  d.setDate(d.getDate() + 1)
  d.setHours(9, 0, 0, 0)
  return d.getTime()
}

async function openWindows() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  return windows.filter((w) => new URL(w.url).origin === self.location.origin)
}

/** Tells the server (works with the app closed), and any open app (works offline). */
async function snooze(data, action) {
  const at = snoozeUntil(action)
  const windows = await openWindows()
  for (const w of windows) w.postMessage({ type: 'snooze', itemId: data.itemId, at })
  const s = data.snooze
  if (!s?.url) return
  try {
    const r = await fetch(s.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ u: s.u, i: s.i, r: s.r, t: s.t, at }),
    })
    if (!r.ok) throw new Error(String(r.status))
  } catch {
    // Offline with the app closed: say so, so the reminder isn't silently lost.
    if (!windows.length) {
      await self.registration.showNotification('Could not snooze', {
        body: 'No connection. Open My Notes to change the reminder.',
        tag: `snooze-failed-${data.itemId}`,
        icon: '/pwa-192x192.png',
        data: { url: data.url || '/' },
      })
    }
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const data = event.notification.data || {}
  if (event.action && event.action.startsWith('snooze-') && data.itemId) {
    event.waitUntil(snooze(data, event.action))
    return
  }
  const url = new URL(data.url || '/', self.location.origin).href
  event.waitUntil(
    (async () => {
      const open = (await openWindows())[0]
      if (open) {
        // The app opens the item itself (no reload, nothing typed is lost).
        open.postMessage({ type: 'open-url', url: new URL(url).pathname })
        return open.focus()
      }
      return self.clients.openWindow(url)
    })(),
  )
})

// ------------------------------------------------------------ Share → My Notes (Android)
// The shared text, link and pictures are kept for the app, which saves them on /share.
const SHARE_DB = 'my-notes-share'

function shareStore(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(SHARE_DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore('shared')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const tx = open.result.transaction('shared', mode)
      const req = run(tx.objectStore('shared'))
      tx.oncomplete = () => resolve(req && req.result)
      tx.onerror = () => reject(tx.error)
    }
  })
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'POST' || url.pathname !== '/share-target') return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const files = form.getAll('images').filter((f) => f instanceof Blob && f.size > 0)
        await shareStore('readwrite', (store) =>
          store.put(
            {
              title: String(form.get('title') || ''),
              text: String(form.get('text') || ''),
              url: String(form.get('url') || ''),
              files: files.slice(0, 10),
              at: Date.now(),
            },
            'pending',
          ),
        )
      } catch (e) {
        console.warn('My Notes: could not keep the shared content', e)
      }
      return Response.redirect('/share', 303)
    })(),
  )
})
