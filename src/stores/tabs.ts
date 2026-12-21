import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

const KEY = 'my-notes:tabs'

interface Saved {
  ids: string[]
  active: string | null
}

function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Saved
    if (Array.isArray(v.ids)) {
      const ids = v.ids.filter((x) => typeof x === 'string')
      return { ids, active: ids.includes(v.active ?? '') ? v.active : (ids[0] ?? null) }
    }
  } catch {
    // Nothing saved yet.
  }
  return { ids: [], active: null }
}

/**
 * Items open in the editor (computer only). The URL says which one is shown; this keeps the
 * others. With one item open there is no tab bar, and the editor works as it always did.
 */
export const useTabsStore = defineStore('tabs', () => {
  const saved = read()
  const ids = ref<string[]>(saved.ids)
  const active = ref<string | null>(saved.active)

  /** An item was opened: goes to its tab, or takes the place of the current tab. */
  function show(id: string) {
    if (!ids.value.includes(id)) {
      const i = active.value ? ids.value.indexOf(active.value) : -1
      ids.value = i < 0 ? [...ids.value, id] : ids.value.map((x, n) => (n === i ? id : x))
    }
    active.value = id
  }

  /** Opens an item in its own tab, right after the current one. */
  function openNew(id: string) {
    if (!ids.value.includes(id)) {
      const i = active.value ? ids.value.indexOf(active.value) : ids.value.length - 1
      ids.value = [...ids.value.slice(0, i + 1), id, ...ids.value.slice(i + 1)]
    }
    active.value = id
  }

  /** Closes a tab. Returns the item to show next, or null when none is left. */
  function close(id: string): string | null {
    const i = ids.value.indexOf(id)
    if (i >= 0) {
      ids.value = ids.value.filter((x) => x !== id)
      if (active.value === id) active.value = ids.value[i] ?? ids.value[i - 1] ?? null
    }
    return active.value
  }

  /** Forgets background tabs whose item is gone. */
  function prune(exists: (id: string) => boolean) {
    const kept = ids.value.filter((id) => id === active.value || exists(id))
    if (kept.length !== ids.value.length) ids.value = kept
  }

  function clear() {
    ids.value = []
    active.value = null
  }

  watch([ids, active], () =>
    localStorage.setItem(KEY, JSON.stringify({ ids: ids.value, active: active.value })),
  )

  return { ids, active, show, openNew, close, prune, clear }
})
