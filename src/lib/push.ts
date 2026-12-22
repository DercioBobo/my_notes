/**
 * Push notifications: reminders reach this phone or browser even when My Notes is closed.
 *
 * The browser gives a push address (a "subscription"); it is saved in Supabase
 * (push_subscriptions). A scheduled job on the server sends due reminders to it, and the
 * service worker (public/push-sw.js) shows them. Not used in the desktop app, which shows
 * Windows notifications itself while it runs.
 */
import { supabase } from '@/sync/supabase'
import { isTauri } from './platform'

const PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() ?? ''
const KEY = 'my-notes:push'

export type PushState =
  | 'on' // this device gets reminders when the app is closed
  | 'off' // could be turned on
  | 'install' // iPhone / iPad: only after Add to Home Screen
  | 'unsupported'

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/** True when this browser could get pushes (some need the app installed first). */
export function pushAvailable(): boolean {
  return (
    !isTauri &&
    !!supabase &&
    !!PUBLIC_KEY &&
    import.meta.env.PROD &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** Whether pushes were turned on here (remembered, so the reminder check can rely on it). */
export const pushOnHere = () => localStorage.getItem(KEY) === 'on'

export async function pushState(): Promise<PushState> {
  if (isTauri || !supabase || !PUBLIC_KEY || !import.meta.env.PROD) return 'unsupported'
  if (isIos() && !isStandalone()) return 'install'
  if (!pushAvailable()) return 'unsupported'
  const sub = await currentSubscription()
  return sub && Notification.permission === 'granted' && pushOnHere() ? 'on' : 'off'
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return (
    (await navigator.serviceWorker.getRegistration()) ??
    (await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]))
  )
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const toBase64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

async function save(sub: PushSubscription) {
  const json = sub.toJSON()
  const { error } = await supabase!.rpc('my_notes_save_push', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_user_agent: navigator.userAgent,
  })
  if (error) throw error
}

/**
 * Turns pushes on for this device (asks for permission if needed; call it from a click).
 * Returns the new state, or throws with a message to show.
 */
export async function enablePush(): Promise<PushState> {
  if (!pushAvailable()) return pushState()
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications are blocked in the browser settings')
  const reg = await registration()
  if (!reg) throw new Error('Could not start the background service. Reload and try again.')
  let sub = await reg.pushManager.getSubscription()
  // A subscription made with another key can't be used: replace it.
  const key = sub?.options.applicationServerKey
  if (sub && key && toBase64url(key) !== toBase64url(keyBytes(PUBLIC_KEY).buffer)) {
    await sub.unsubscribe()
    sub = null
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(PUBLIC_KEY),
  })
  await save(sub)
  localStorage.setItem(KEY, 'on')
  return 'on'
}

/** Stops pushes to this device (also used when signing out). */
export async function disablePush(): Promise<void> {
  localStorage.removeItem(KEY)
  const sub = await currentSubscription().catch(() => null)
  if (!sub) return
  try {
    await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  } catch (e) {
    console.warn('My Notes: could not remove the push address', e)
  }
  await sub.unsubscribe().catch(() => false)
}

/**
 * At start-up (signed in): saves the push address again if it is on, in case the browser
 * changed it or the server forgot it. Cheap, and never shows anything.
 */
export async function refreshPush(): Promise<void> {
  if (!pushAvailable() || !pushOnHere() || Notification.permission !== 'granted') return
  try {
    const sub = await currentSubscription()
    if (sub) await save(sub)
    else await enablePush()
  } catch (e) {
    console.warn('My Notes: could not refresh push notifications', e)
  }
}
