import { ref } from 'vue'
import type { Update } from '@tauri-apps/plugin-updater'
import { isTauri } from './platform'

/**
 * Desktop app updates (Tauri updater). The app asks
 * https://dbnotes-app.vercel.app/updates/latest.json for a newer version, downloads it in the
 * background (checked against the public key in tauri.conf.json), then asks to restart.
 * The web app updates through its service worker instead (main.ts).
 */
export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'none'; at: number }
  | { kind: 'downloading'; version: string; percent: number | null }
  | { kind: 'ready'; version: string; notes: string }
  | { kind: 'error'; message: string }

export const appVersion = __APP_VERSION__
export const canUpdate = isTauri && import.meta.env.PROD
export const updateState = ref<UpdateState>({ kind: 'idle' })

let pending: Update | null = null
let running: Promise<void> | null = null

/** Looks for a newer version and downloads it. Safe to call often: only one runs at a time. */
export function checkForUpdate(): Promise<void> {
  if (!canUpdate) return Promise.resolve()
  if (updateState.value.kind === 'ready') return Promise.resolve()
  running ??= run().finally(() => (running = null))
  return running
}

async function run() {
  updateState.value = { kind: 'checking' }
  try {
    const { check } = await import('@tauri-apps/plugin-updater')
    const update = await check({ timeout: 30_000 })
    if (!update) {
      updateState.value = { kind: 'none', at: Date.now() }
      return
    }
    let total = 0
    let done = 0
    updateState.value = { kind: 'downloading', version: update.version, percent: null }
    await update.download((e) => {
      if (e.event === 'Started') total = e.data.contentLength ?? 0
      else if (e.event === 'Progress') {
        done += e.data.chunkLength
        updateState.value = {
          kind: 'downloading',
          version: update.version,
          percent: total ? Math.min(100, Math.round((done / total) * 100)) : null,
        }
      }
    })
    pending = update
    updateState.value = { kind: 'ready', version: update.version, notes: update.body ?? '' }
  } catch (e) {
    updateState.value = { kind: 'error', message: friendlyUpdateError(e) }
  }
}

/** Installs the downloaded version and restarts the app. */
export async function installAndRestart(): Promise<void> {
  if (!pending) return
  try {
    await pending.install()
    const { relaunch } = await import('@tauri-apps/plugin-process')
    await relaunch()
  } catch (e) {
    updateState.value = { kind: 'error', message: friendlyUpdateError(e) }
  }
}

export function friendlyUpdateError(e: unknown): string {
  const msg = String((e as Error)?.message ?? e)
  if (/network|connect|dns|timed? ?out|offline|error sending request/i.test(msg)) {
    return 'Could not check for updates: no connection.'
  }
  if (/signature/i.test(msg)) return 'The update was not signed correctly, so it was not installed.'
  return `Could not update: ${msg}`
}
