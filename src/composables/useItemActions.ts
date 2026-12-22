import { useRoute, useRouter } from 'vue-router'
import {
  ArchiveRestore,
  Bell,
  BellOff,
  CalendarClock,
  CircleCheck,
  Circle,
  Copy,
  FolderInput,
  Layers2,
  Share2,
  Inbox,
  Pin,
  PinOff,
  SquareCheck,
  StickyNote,
  Sun,
  SunDim,
  Trash2,
  X,
} from '@lucide/vue'
import { nextAfterDue, type Repeat } from '@/lib/repeat'
import { dayKey } from '@/lib/today'
import * as repo from '@/db/repo'
import { INBOX_ID, type ItemRecord } from '@/db/types'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import type { MenuEntry } from '@/stores/menu'
import { supabaseConfigured } from '@/sync/supabase'
import { useTabsStore } from '@/stores/tabs'
import { itemIdFromRoute, scopeFromRoute, scopeRoute } from '@/lib/routes'
import { formatWhen, reminderPresets } from '@/lib/when'

/** Tabs exist only where the editor sits next to the list. */
export const TABS_QUERY = '(min-width: 1024px)'

export const listColorVar = (color: string) => `var(--c-${color})`

/** Item actions shared by rows, the editor, swipes and keyboard shortcuts. */
export function useItemActions() {
  const data = useDataStore()
  const ui = useUiStore()
  const tabs = useTabsStore()
  const route = useRoute()
  const router = useRouter()

  function closeEditorIf(id: string) {
    const isOpen = itemIdFromRoute(route) === id
    const next = tabs.close(id)
    if (isOpen) router.replace(scopeRoute(scopeFromRoute(route), next))
  }

  function openInNewTab(item: ItemRecord) {
    tabs.openNew(item.id)
    ui.selectedId = item.id
    router.push(scopeRoute(scopeFromRoute(route), item.id))
  }

  async function toggleComplete(item: ItemRecord) {
    await repo.toggleComplete(item.id)
    // A repeating task moves on to its next date instead of being ticked off.
    if (item.kind === 'task' && !item.completed && item.repeat) {
      // The same date the database just worked out (the list updates a moment later).
      const next = nextAfterDue(item.repeat, item.remindAt, Date.now())
      const { remindAt, plannedOn } = item
      ui.toast(`Done. Next: ${formatWhen(next)}`, {
        label: 'Undo',
        run: () => repo.updateItem(item.id, { remindAt, plannedOn }),
      })
    }
  }

  async function toggleKind(item: ItemRecord) {
    const kind = item.kind === 'task' ? 'note' : 'task'
    await repo.setKind(item.id, kind)
    ui.toast(kind === 'note' ? 'Changed to a note' : 'Changed to a task', {
      label: 'Undo',
      run: () => repo.updateItem(item.id, { kind: item.kind, completed: item.completed }),
    })
  }

  async function setReminder(item: ItemRecord, at: number | null, repeat?: Repeat | null) {
    const before = item.remindAt
    const beforeRepeat = item.repeat
    await repo.setReminder(item.id, at, repeat)
    ui.toast(at === null ? 'Reminder removed' : `Reminder set for ${formatWhen(at)}`, {
      label: 'Undo',
      run: () => repo.setReminder(item.id, before, beforeRepeat),
    })
  }

  async function toggleToday(item: ItemRecord) {
    const on = item.plannedOn !== dayKey()
    await repo.setPlannedToday(item.id, on)
    ui.toast(on ? 'Added to Today' : 'Removed from Today', {
      label: 'Undo',
      run: () => repo.updateItem(item.id, { plannedOn: item.plannedOn }),
    })
  }

  /** Opens the item with its reminder picker. */
  function pickReminder(item: ItemRecord) {
    ui.reminderPickerFor = item.id
    router.push(scopeRoute(scopeFromRoute(route), item.id))
  }

  function reminderEntries(item: ItemRecord): MenuEntry[] {
    return [
      ...reminderPresets().map((p) => ({
        label: `${p.label} · ${formatWhen(p.at)}`,
        icon: Bell,
        run: () => setReminder(item, p.at),
      })),
      { label: 'Pick a date and time…', icon: CalendarClock, run: () => pickReminder(item) },
      ...(item.remindAt !== null
        ? [{ label: 'Remove reminder', icon: BellOff, danger: true, run: () => setReminder(item, null) }]
        : []),
    ]
  }

  async function togglePin(item: ItemRecord) {
    await repo.togglePin(item.id)
  }

  async function move(item: ItemRecord, listId: string) {
    if (data.effectiveListId(item) === listId) return
    await repo.moveItem(item.id, listId)
    ui.toast(`Moved to ${data.listName(listId)}`)
  }

  async function duplicate(item: ItemRecord) {
    const copy = await repo.duplicateItem(item.id)
    if (copy) ui.toast('Duplicated')
  }

  async function trash(item: ItemRecord) {
    closeEditorIf(item.id)
    await repo.trashItem(item.id)
    ui.toast('Moved to Trash', { label: 'Undo', run: () => repo.restoreItem(item.id) })
  }

  async function restore(item: ItemRecord) {
    await repo.restoreItem(item.id)
    ui.toast(`Restored to ${data.listName(data.effectiveListId(item))}`)
  }

  async function purge(item: ItemRecord) {
    if (!window.confirm(`Delete "${item.title || 'Untitled'}" forever? This cannot be undone.`))
      return
    closeEditorIf(item.id)
    await repo.purgeItem(item.id)
  }

  function moveEntries(item: ItemRecord): MenuEntry[] {
    const current = data.effectiveListId(item)
    return [
      { label: 'Inbox', icon: Inbox, checked: current === INBOX_ID, run: () => move(item, INBOX_ID) },
      ...data.lists.map((l) => ({
        label: l.name,
        dot: listColorVar(l.color),
        checked: current === l.id,
        run: () => move(item, l.id),
      })),
    ]
  }

  function menuEntries(item: ItemRecord): MenuEntry[] {
    if (item.deletedAt) {
      return [
        { label: 'Restore', icon: ArchiveRestore, run: () => restore(item) },
        { label: 'Delete forever', icon: X, danger: true, run: () => purge(item) },
      ]
    }
    const done: MenuEntry[] =
      item.kind === 'task'
        ? [
            {
              label: item.completed ? 'Mark as not done' : 'Mark as done',
              icon: item.completed ? Circle : CircleCheck,
              hint: 'X',
              run: () => toggleComplete(item),
            },
          ]
        : []
    const tab: MenuEntry[] =
      window.matchMedia(TABS_QUERY).matches && itemIdFromRoute(route) !== item.id
        ? [{ label: 'Open in new tab', icon: Layers2, run: () => openInNewTab(item) }]
        : []
    const share: MenuEntry[] = supabaseConfigured
      ? [{ label: 'Share link…', icon: Share2, run: () => (ui.shareFor = item.id) }]
      : []
    const today: MenuEntry = {
      label: item.plannedOn === dayKey() ? 'Remove from Today' : 'Add to Today',
      icon: item.plannedOn === dayKey() ? SunDim : Sun,
      run: () => toggleToday(item),
    }
    return [
      ...tab,
      ...done,
      today,
      {
        label: item.remindAt !== null ? `Reminder · ${formatWhen(item.remindAt)}` : 'Remind me',
        icon: Bell,
        hint: 'R',
        children: () => reminderEntries(item),
      },
      {
        label: item.kind === 'task' ? 'Change to note' : 'Change to task',
        icon: item.kind === 'task' ? StickyNote : SquareCheck,
        hint: 'T',
        run: () => toggleKind(item),
      },
      {
        label: item.pinned ? 'Unpin' : 'Pin',
        icon: item.pinned ? PinOff : Pin,
        hint: 'P',
        run: () => togglePin(item),
      },
      { label: 'Move to', icon: FolderInput, hint: 'M', children: () => moveEntries(item) },
      { label: 'Duplicate', icon: Copy, run: () => duplicate(item) },
      ...share,
      { label: 'Delete', icon: Trash2, danger: true, hint: 'Del', run: () => trash(item) },
    ]
  }

  return {
    openInNewTab,
    toggleComplete,
    toggleToday,
    toggleKind,
    setReminder,
    pickReminder,
    reminderEntries,
    togglePin,
    move,
    duplicate,
    trash,
    restore,
    purge,
    menuEntries,
    moveEntries,
  }
}
