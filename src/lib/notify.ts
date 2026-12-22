import { isTauri } from './platform'

/**
 * System notifications for reminders.
 *  - Desktop app: a Windows notification through the Tauri notification plugin.
 *  - Web / PWA: the browser Notification API (through the service worker when there is one,
 *    which Android and installed iPhone apps need). It only works while the app is open.
 */

/** Same buttons as on pushed reminders (public/push-sw.js). */
const SNOOZE_ACTIONS = [
  { action: 'snooze-10', title: '10 min' },
  { action: 'snooze-tomorrow', title: 'Tomorrow' },
  { action: 'snooze-60', title: '1 hour' },
]

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported'

export async function notifyPermission(): Promise<NotifyPermission> {
  if (isTauri) {
    try {
      const { isPermissionGranted } = await import('@tauri-apps/plugin-notification')
      return (await isPermissionGranted()) ? 'granted' : 'default'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission
}

/** Must be called from a click (browsers only ask after a user action). */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (isTauri) {
    try {
      const { requestPermission } = await import('@tauri-apps/plugin-notification')
      return (await requestPermission()) === 'granted' ? 'granted' : 'denied'
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}

export interface NotifyOptions {
  title: string
  body?: string
  /** Same tag = replaces an older notification for the same item. */
  tag?: string
  /** Web only: what to do when the notification is clicked. */
  onClick?: () => void
  /** A reminder's item: notifications from the service worker get snooze buttons. */
  itemId?: string
  url?: string
}

export async function showNotification(opts: NotifyOptions): Promise<boolean> {
  if ((await notifyPermission()) !== 'granted') return false
  try {
    if (isTauri) {
      const { sendNotification } = await import('@tauri-apps/plugin-notification')
      sendNotification({ title: opts.title, body: opts.body })
      return true
    }
    const options = { body: opts.body, tag: opts.tag, icon: '/pwa-192x192.png' }
    try {
      // A page notification can open the item when clicked.
      const n = new Notification(opts.title, options)
      n.onclick = () => {
        window.focus()
        opts.onClick?.()
        n.close()
      }
      return true
    } catch {
      // Android Chrome and installed iPhone apps only allow notifications from the service worker.
      const reg = await navigator.serviceWorker?.getRegistration?.()
      if (!reg) return false
      await reg.showNotification(opts.title, {
        ...options,
        data: { url: opts.url ?? '/', itemId: opts.itemId },
        // The service worker handles the buttons (public/push-sw.js).
        ...(opts.itemId ? { actions: SNOOZE_ACTIONS } : {}),
      } as NotificationOptions)
      return true
    }
  } catch (e) {
    console.warn('My Notes: notification failed', e)
    return false
  }
}
