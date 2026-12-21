import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { db } from '@/db/db'
import { newToken } from '@/lib/share'
import { supabase } from '@/sync/supabase'
import { syncEngine } from '@/sync/engine'
import { useAuthStore } from './auth'

export interface Share {
  itemId: string
  token: string
  canEdit: boolean
}

const COLUMNS = 'item_id, token, can_edit'
const fromRow = (r: { item_id: string; token: string; can_edit: boolean }): Share => ({
  itemId: r.item_id,
  token: r.token,
  canEdit: r.can_edit,
})

/** Your share links. They live only on the server: making or changing one needs a connection. */
export const useSharesStore = defineStore('shares', () => {
  const auth = useAuthStore()
  const shares = ref<Share[]>([])
  const byItem = computed(() => new Map(shares.value.map((s) => [s.itemId, s])))
  let loadedFor: string | null = null

  // Another account, or signed out.
  watch(
    () => auth.userId,
    () => {
      shares.value = []
      loadedFor = null
    },
  )

  /** Loads the links once (again with `force`). Returns an error message, or null. */
  async function load(force = false): Promise<string | null> {
    const user = auth.session?.user.id
    if (!supabase || !user) return 'Sign in to share.'
    if (loadedFor === user && !force) return null
    loadedFor = user
    const { data, error } = await supabase.from('shares').select(COLUMNS)
    if (error) {
      loadedFor = null
      return explain(error)
    }
    shares.value = data.map(fromRow)
    return null
  }

  async function create(itemId: string, canEdit: boolean): Promise<string | null> {
    if (!supabase || !auth.session) return 'Sign in to share.'
    if (!(await uploaded(itemId))) {
      return 'This item is not synced yet. Check your connection and try again.'
    }
    const { data, error } = await supabase
      .from('shares')
      .insert({ item_id: itemId, token: newToken(), can_edit: canEdit })
      .select(COLUMNS)
      .single()
    // 23505: already shared from another device.
    if (error?.code === '23505') return load(true)
    if (error) return explain(error)
    put(fromRow(data))
    return null
  }

  async function setCanEdit(itemId: string, canEdit: boolean): Promise<string | null> {
    if (!supabase) return null
    const { data, error } = await supabase
      .from('shares')
      .update({ can_edit: canEdit })
      .eq('item_id', itemId)
      .select(COLUMNS)
      .maybeSingle()
    if (error) return explain(error)
    if (!data) return load(true) // stopped on another device
    put(fromRow(data))
    return null
  }

  /** Stops the link. Sharing again makes a new one. */
  async function stop(itemId: string): Promise<string | null> {
    if (!supabase) return null
    // Without a session this would delete nothing and still look fine.
    if (!auth.session) return 'Sign in to share.'
    const { error } = await supabase.from('shares').delete().eq('item_id', itemId)
    if (error) return explain(error)
    shares.value = shares.value.filter((s) => s.itemId !== itemId)
    return null
  }

  function put(share: Share) {
    shares.value = [...shares.value.filter((s) => s.itemId !== share.itemId), share]
  }

  return { byItem, load, create, setCanEdit, stop }
})

/** Waits until the server has the item (a link can only point to something that is there). */
async function uploaded(itemId: string): Promise<boolean> {
  const until = Date.now() + 10_000
  for (;;) {
    const item = await db.items.get(itemId)
    if (!item) return false
    if (!item.dirty) return true
    if (Date.now() > until || !navigator.onLine) return false
    await syncEngine.syncNow()
    await new Promise((r) => setTimeout(r, 200))
  }
}

function explain(error: { message: string; code?: string }): string {
  if (/fetch|network/i.test(error.message)) return 'No connection. Check your internet.'
  // The table does not exist: schema.sql has not been run since sharing was added.
  if (error.code === '42P01' || error.code === 'PGRST205') {
    return 'Sharing is not set up yet: run supabase/schema.sql again in Supabase (see the README).'
  }
  return error.message
}
