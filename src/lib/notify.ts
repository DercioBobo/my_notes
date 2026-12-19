import { isTauri } from './platform'

/**
 * System notifications for reminders.
 *  - Desktop app: a Windows notification through the Tauri notification plugin.
 *  - Web / PWA: the browser Notification API (through the service worker when there is one,
 *    which Android and installed iPhone apps need). It only works while the app is open.
 */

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
      await reg.showNotification(opts.title, options)
      return true
    }
  } catch (e) {
    console.warn('My Notes: notification failed', e)
    return false
  }
}
