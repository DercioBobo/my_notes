import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { liveQuery, type Subscription } from 'dexie'
import { db } from '@/db/db'
import { inToday, todayItems } from '@/lib/today'
import { useNow } from '@/composables/useNow'
import { sortItems, type SortBy } from '@/lib/sortItems'
import { firstReminderAt } from '@/lib/stepReminders'
import { INBOX_ID, type ItemRecord, type ListRecord, type Scope, type ViewId } from '@/db/types'

export const VIEW_TITLES: Record<ViewId, string> = {
  today: 'Today',
  all: 'All',
  scheduled: 'Scheduled',
  pinned: 'Pinned',
  tasks: 'Tasks',
  notes: 'Notes',
  completed: 'Completed',
  trash: 'Trash',
}

/** Has a reminder that still matters (not ticked off, not in the Trash). */
/** Has a reminder: its own, or on a checklist line in its note. */
export const isScheduled = (i: ItemRecord) =>
  !i.completed && !i.deletedAt && firstReminderAt(i) !== null

/**
 * Read model of the local database. It mirrors IndexedDB through Dexie liveQuery, so any write
 * (from this window, another window, or the sync engine) shows up here automatically.
 */
export const useDataStore = defineStore('data', () => {
  const rawLists = shallowRef<ListRecord[]>([])
  const rawItems = shallowRef<ItemRecord[]>([])
  const listsLoaded = ref(false)
  const itemsLoaded = ref(false)
  const ready = computed(() => listsLoaded.value && itemsLoaded.value)
  const subs: Subscription[] = []
  /** Today's items change at midnight and as reminders come due. */
  const now = useNow()

  function start() {
    if (subs.length) return
    subs.push(
      liveQuery(() => db.lists.toArray()).subscribe({
        next: (v) => {
          rawLists.value = v
          listsLoaded.value = true
        },
        error: (e) => console.error('lists query failed', e),
      }),
      liveQuery(() => db.items.toArray()).subscribe({
        next: (v) => {
          rawItems.value = v
          itemsLoaded.value = true
        },
        error: (e) => console.error('items query failed', e),
      }),
    )
  }

  function stop() {
    subs.splice(0).forEach((s) => s.unsubscribe())
  }

  const lists = computed(() =>
    rawLists.value
      .filter((l) => !l.deletedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt),
  )
  const listById = computed(() => new Map(lists.value.map((l) => [l.id, l])))
  const items = computed(() => rawItems.value.filter((i) => !i.purged))
  const itemById = computed(() => new Map(items.value.map((i) => [i.id, i])))

  /** Resolves once a just-saved item is in the read model (a moment after the write). */
  function whenItem(id: string): Promise<void> {
    return new Promise((resolve) => {
      if (itemById.value.has(id)) return resolve()
      const done = () => {
        stopWatch()
        clearTimeout(timer)
        resolve()
      }
      const stopWatch = watch(itemById, (m) => m.has(id) && done(), { flush: 'sync' })
      const timer = setTimeout(done, 2000)
    })
  }

  /** Items whose list was deleted on another device are shown in the Inbox. */
  function effectiveListId(item: ItemRecord): string {
    return listById.value.has(item.listId) ? item.listId : INBOX_ID
  }

  function listName(listId: string): string {
    return listById.value.get(listId)?.name ?? 'Inbox'
  }

  function listExists(listId: string): boolean {
    return listId === INBOX_ID || listById.value.has(listId)
  }

  const counts = computed(() => {
    const perList = new Map<string, number>()
    let all = 0
    let pinned = 0
    let scheduled = 0
    let tasks = 0
    let notes = 0
    let completed = 0
    let trash = 0
    let today = 0
    const t = now.value
    for (const item of items.value) {
      if (item.deletedAt) {
        trash++
        continue
      }
      if (item.completed) {
        completed++
        continue
      }
      all++
      if (inToday(item, t)) today++
      if (item.pinned) pinned++
      if (isScheduled(item)) scheduled++
      if (item.kind === 'note') notes++
      else tasks++
      const id = effectiveListId(item)
      perList.set(id, (perList.get(id) ?? 0) + 1)
    }
    return { perList, today, all, scheduled, pinned, tasks, notes, completed, trash }
  })

  /** Items for a list or view: `open` is the main list, `completed` the collapsed section. */
  function itemsFor(
    scope: Scope,
    at: number = now.value,
    /** Lists, All, Pinned, Tasks and Notes. The other views have their own order. */
    sort: SortBy = 'manual',
  ): { open: ItemRecord[]; completed: ItemRecord[] } {
    const split = (list: ItemRecord[]) => splitBy(list, sort)
    const live = items.value.filter((i) => !i.deletedAt)
    if (scope.kind === 'list') {
      const mine = live.filter((i) => effectiveListId(i) === scope.id)
      return split(mine)
    }
    switch (scope.id) {
      case 'today':
        return todayItems(live, at)
      case 'all':
        return split(live)
      case 'scheduled':
        return {
          open: live
            .filter(isScheduled)
            .sort((a, b) => (firstReminderAt(a) as number) - (firstReminderAt(b) as number)),
          completed: [],
        }
      case 'pinned':
        return split(live.filter((i) => i.pinned))
      case 'tasks':
        return split(live.filter((i) => i.kind === 'task'))
      case 'notes':
        return split(live.filter((i) => i.kind === 'note'))
      case 'completed':
        return {
          open: live
            .filter((i) => i.completed)
            .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
          completed: [],
        }
      case 'trash':
        return {
          open: items.value
            .filter((i) => i.deletedAt)
            .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)),
          completed: [],
        }
    }
  }

  function splitBy(list: ItemRecord[], sort: SortBy) {
    return {
      open: sortItems(
        list.filter((i) => !i.completed),
        sort,
      ),
      completed: list
        .filter((i) => i.completed)
        .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
    }
  }

  /** Number of records with local changes not yet sent to the server. */
  const pendingCount = computed(
    () =>
      rawLists.value.filter((l) => l.dirty).length + rawItems.value.filter((i) => i.dirty).length,
  )

  return {
    ready,
    start,
    stop,
    lists,
    listById,
    items,
    itemById,
    counts,
    pendingCount,
    whenItem,
    effectiveListId,
    listName,
    listExists,
    itemsFor,
  }
})
