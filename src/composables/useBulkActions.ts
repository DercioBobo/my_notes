import { Bell, BellOff, CalendarClock, Inbox } from '@lucide/vue'
import * as repo from '@/db/repo'
import { INBOX_ID, type ItemKind, type ItemRecord } from '@/db/types'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import type { MenuEntry } from '@/stores/menu'
import { formatWhen, reminderPresets } from '@/lib/when'
import { listColorVar } from './useItemActions'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Actions on several items at once (the selection). Every change can be undone. */
export function useBulkActions() {
  const data = useDataStore()
  const ui = useUiStore()

  /** The selected items that still exist, in the order they were picked. */
  function picked(): ItemRecord[] {
    return ui.marked
      .map((id) => data.itemById.get(id))
      .filter((i): i is ItemRecord => !!i && !i.purged)
  }

  /** Changes the items, then offers Undo that puts the changed fields back. */
  async function change(
    items: ItemRecord[],
    patch: (i: ItemRecord) => repo.ItemPatch | null,
    message: (n: number) => string,
  ) {
    const changes: { id: string; patch: repo.ItemPatch }[] = []
    const undo: { id: string; patch: repo.ItemPatch }[] = []
    for (const item of items) {
      const p = patch(item)
      if (!p) continue
      changes.push({ id: item.id, patch: p })
      const before: Record<string, unknown> = {}
      for (const key of Object.keys(p)) before[key] = item[key as keyof ItemRecord]
      undo.push({ id: item.id, patch: before as repo.ItemPatch })
    }
    if (!changes.length) {
      ui.toast('Nothing to change')
      return
    }
    const n = await repo.updateItems(changes)
    ui.toast(message(n), { label: 'Undo', run: () => repo.updateItems(undo) })
  }

  /** Ticks off the tasks; if all are already ticked, unticks them. Notes are skipped. */
  async function toggleDone(items = picked()) {
    const tasks = items.filter((i) => i.kind === 'task')
    if (!tasks.length) {
      ui.toast('Notes can’t be ticked off')
      return
    }
    const done = !tasks.every((i) => i.completed)
    await change(
      tasks,
      (i) => (i.completed === done ? null : { completed: done }),
      (n) => `${plural(n, 'task')} ${done ? 'done' : 'not done'}`,
    )
    if (done) ui.clearMarked()
  }

  async function togglePin(items = picked()) {
    const pin = !items.every((i) => i.pinned)
    await change(
      items,
      (i) => (i.pinned === pin ? null : { pinned: pin }),
      (n) => `${pin ? 'Pinned' : 'Unpinned'} ${plural(n, 'item')}`,
    )
  }

  async function setKind(kind: ItemKind, items = picked()) {
    await change(
      items,
      (i) => (i.kind === kind ? null : { kind, completed: false }),
      (n) => `Changed ${plural(n, 'item')} to ${kind}s`,
    )
  }

  async function move(listId: string, items = picked()) {
    await change(
      items,
      (i) => (data.effectiveListId(i) === listId ? null : { listId }),
      (n) => `Moved ${plural(n, 'item')} to ${data.listName(listId)}`,
    )
  }

  async function remind(at: number | null, items = picked()) {
    await change(
      items,
      (i) => (i.remindAt === at ? null : { remindAt: at }),
      (n) =>
        at === null
          ? `Removed ${plural(n, 'reminder')}`
          : `Reminder set for ${plural(n, 'item')}: ${formatWhen(at)}`,
    )
  }

  async function trash(items = picked()) {
    const ids = items.filter((i) => !i.deletedAt).map((i) => i.id)
    if (!ids.length) return
    await repo.trashItems(ids)
    ui.clearMarked()
    ui.toast(`Moved ${plural(ids.length, 'item')} to Trash`, {
      label: 'Undo',
      run: () => repo.restoreItems(ids),
    })
  }

  async function restore(items = picked()) {
    const ids = items.filter((i) => i.deletedAt).map((i) => i.id)
    if (!ids.length) return
    await repo.restoreItems(ids)
    ui.clearMarked()
    ui.toast(`Restored ${plural(ids.length, 'item')}`, {
      label: 'Undo',
      run: () => repo.trashItems(ids),
    })
  }

  async function purge(items = picked()) {
    const ids = items.map((i) => i.id)
    if (!ids.length) return
    if (!window.confirm(`Delete ${plural(ids.length, 'item')} forever? This cannot be undone.`))
      return
    await repo.purgeItems(ids)
    ui.clearMarked()
    ui.toast(`Deleted ${plural(ids.length, 'item')} forever`)
  }

  function moveEntries(): MenuEntry[] {
    return [
      { label: 'Inbox', icon: Inbox, run: () => move(INBOX_ID) },
      ...data.lists.map((l) => ({
        label: l.name,
        dot: listColorVar(l.color),
        run: () => move(l.id),
      })),
    ]
  }

  function remindEntries(pickDate: () => void): MenuEntry[] {
    return [
      ...reminderPresets().map((p) => ({
        label: `${p.label} · ${formatWhen(p.at)}`,
        icon: Bell,
        run: () => remind(p.at),
      })),
      { label: 'Pick a date and time…', icon: CalendarClock, run: pickDate },
      ...(picked().some((i) => i.remindAt !== null)
        ? [{ label: 'Remove reminders', icon: BellOff, danger: true, run: () => remind(null) }]
        : []),
    ]
  }

  return {
    picked,
    toggleDone,
    togglePin,
    setKind,
    move,
    remind,
    trash,
    restore,
    purge,
    moveEntries,
    remindEntries,
  }
}
