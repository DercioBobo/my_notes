import { liveQuery, type Subscription } from 'dexie'
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { db } from '@/db/db'
import { supabase } from './supabase'
import { pullChanges, pushChanges, type RemoteApi } from './core'
import { useSyncStore } from '@/stores/sync'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'
import { mergeDuplicateLists } from '@/db/repo'

const LAST_SYNC_KEY = 'my-notes:last-sync'

function supabaseRemote(client: SupabaseClient): RemoteApi {
  return {
    async upsert(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: 'user_id,id' })
      if (error) throw new Error(error.message)
    },
    async pullSince(table, afterSeq, limit) {
      const { data, error } = await client
        .from(table)
        .select('*')
        .gt('seq', afterSeq)
        .order('seq', { ascending: true })
        .limit(limit)
      if (error) throw new Error(error.message)
      return data ?? []
    },
  }
}

/**
 * Background sync. Never blocks the interface: the app always reads and writes IndexedDB,
 * and this engine copies changes to and from Supabase when it can.
 *
 * It syncs: on start, shortly after any local change, when the connection comes back,
 * when the app becomes visible again, when another device changes something (realtime),
 * every 5 minutes as a safety net, and when you press "Sync now".
 */
class SyncEngine {
  private remote: RemoteApi | null = null
  private running = false
  private again = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private interval: ReturnType<typeof setInterval> | undefined
  private dirtySub: Subscription | null = null
  private channel: RealtimeChannel | null = null
  private started = false

  private get status() {
    return useSyncStore()
  }

  start() {
    if (!supabase || this.started) return
    this.started = true
    this.remote = supabaseRemote(supabase)
    const saved = Number(localStorage.getItem(LAST_SYNC_KEY))
    if (saved) this.status.lastSyncedAt = saved

    window.addEventListener('online', this.onOnline)
    window.addEventListener('offline', this.onOffline)
    document.addEventListener('visibilitychange', this.onVisible)
    this.interval = setInterval(() => this.syncNow(), 5 * 60 * 1000)

    // Any local write (from any window) marks rows dirty -> push soon.
    this.dirtySub = liveQuery(async () => {
      const [a, b] = await Promise.all([
        db.lists.where('dirty').equals(1).count(),
        db.items.where('dirty').equals(1).count(),
      ])
      return a + b
    }).subscribe((n) => {
      if (n > 0) this.schedule(800)
    })

    this.subscribeRealtime()
    this.syncNow()
  }

  stop() {
    if (!this.started) return
    this.started = false
    clearTimeout(this.timer)
    clearInterval(this.interval)
    window.removeEventListener('online', this.onOnline)
    window.removeEventListener('offline', this.onOffline)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.dirtySub?.unsubscribe()
    this.dirtySub = null
    if (this.channel && supabase) supabase.removeChannel(this.channel)
    this.channel = null
    this.status.realtime = false
  }

  /** Re-subscribes realtime after a new sign-in (the token changed). */
  restart() {
    this.stop()
    this.start()
  }

  schedule(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.syncNow(), ms)
  }

  async syncNow(): Promise<void> {
    if (!this.remote || !this.started) return
    const status = this.status
    status.online = navigator.onLine
    if (!navigator.onLine) return
    const auth = useAuthStore()
    if (!auth.session) {
      status.error = 'Signed out. Sign in again to sync.'
      return
    }
    if (this.running) {
      this.again = true
      return
    }
    this.running = true
    status.syncing = true
    try {
      await pushChanges(this.remote, auth.session.user.id)
      await pullChanges(this.remote)
      // The same list made on two devices while offline: one list again.
      const merged = await mergeDuplicateLists()
      if (merged.length) {
        this.again = true // send the merge right away
        useUiStore().toast(
          merged.length === 1
            ? `Merged the lists named "${merged[0]}"`
            : `Merged lists with the same name: ${merged.join(', ')}`,
        )
      }
      status.error = null
      status.lastSyncedAt = Date.now()
      localStorage.setItem(LAST_SYNC_KEY, String(status.lastSyncedAt))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      status.error = /fetch|network|Failed to fetch/i.test(msg)
        ? 'Could not reach the server. Will retry.'
        : msg
      console.warn('Sync failed:', msg)
      this.schedule(30_000)
    } finally {
      this.running = false
      status.syncing = false
      if (this.again) {
        this.again = false
        this.schedule(100)
      }
    }
  }

  private subscribeRealtime() {
    if (!supabase) return
    const auth = useAuthStore()
    const userId = auth.session?.user.id
    if (!userId) return
    const onChange = () => this.schedule(300)
    this.channel = supabase
      .channel(`my-notes-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'items', filter: `user_id=eq.${userId}` },
        onChange,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists', filter: `user_id=eq.${userId}` },
        onChange,
      )
      .subscribe((state) => {
        this.status.realtime = state === 'SUBSCRIBED'
        // Catch up on anything missed while the channel was down.
        if (state === 'SUBSCRIBED') this.schedule(300)
      })
  }

  private onOnline = () => {
    this.status.online = true
    this.syncNow()
  }

  private onOffline = () => {
    this.status.online = false
  }

  private onVisible = () => {
    if (document.visibilityState === 'visible') this.syncNow()
  }
}

export const syncEngine = new SyncEngine()
