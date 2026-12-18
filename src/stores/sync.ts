import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useDataStore } from './data'
import { useAuthStore } from './auth'

/** Reactive sync status shown in the sidebar and in Settings. */
export const useSyncStore = defineStore('sync', () => {
  /** "local": no Supabase keys, the app is local-only. */
  const enabled = ref(false)
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  const syncing = ref(false)
  const lastSyncedAt = ref<number | null>(null)
  const error = ref<string | null>(null)
  const realtime = ref(false)

  const data = useDataStore()
  const auth = useAuthStore()

  const status = computed<
    'local' | 'offline' | 'signedout' | 'syncing' | 'error' | 'pending' | 'synced'
  >(() => {
    if (!enabled.value) return 'local'
    if (!online.value) return 'offline'
    if (!auth.session) return 'signedout'
    if (syncing.value) return 'syncing'
    if (error.value) return 'error'
    if (data.pendingCount > 0) return 'pending'
    return 'synced'
  })

  const label = computed(() => {
    switch (status.value) {
      case 'local':
        return 'Local only'
      case 'offline':
        return data.pendingCount ? `Offline · ${data.pendingCount} to sync` : 'Offline'
      case 'signedout':
        return 'Sign in to sync'
      case 'syncing':
        return 'Syncing…'
      case 'error':
        return 'Sync problem'
      case 'pending':
        return `${data.pendingCount} change${data.pendingCount === 1 ? '' : 's'} to sync`
      default:
        return 'Synced'
    }
  })

  return { enabled, online, syncing, lastSyncedAt, error, realtime, status, label }
})
