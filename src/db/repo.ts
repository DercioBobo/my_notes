/**
 * All local writes go through this module. Every write:
 *  - happens in IndexedDB first (the UI never waits for the network),
 *  - bumps `updatedAt` (used for "most recent edit wins"),
 *  - marks the record `dirty` so the sync engine pushes it later.
 */
import type { JSONContent } from '@tiptap/vue-3'
import { db } from './db'
import { INBOX_ID, type ItemKind, type ItemRecord, type ListColor, type ListRecord } from './types'
import { newId } from '@/lib/id'
import { parseCapture, type CaptureOptions } from '@/lib/parseCapture'
import { docFromText, normalizeName, tagToListName } from '@/lib/text'
import { nextAfterDue, type Repeat } from '@/lib/repeat'
import { dayKey } from '@/lib/today'

export const TRASH_DAYS = 30
const DAY = 24 * 60 * 60 * 1000

/** A timestamp that is always newer than the record's previous one, even if the clock moved back. */
export function nextStamp(prev?: { updatedAt: number }): number {
  const now = Date.now()
  return prev && prev.updatedAt >= now ? prev.updatedAt + 1 : now
}

// ---------------------------------------------------------------- lists

export async function findListByName(name: string): Promise<ListRecord | undefined> {
  const key = normalizeName(name)
  if (!key) return undefined
  const all = await db.lists.toArray()
  return all.find((l) => !l.deletedAt && normalizeName(l.name) === key)
}

/** Colours given to new lists in turn (blue is left for the Inbox until last). */
const AUTO_COLORS: ListColor[] = ['orange', 'green', 'purple', 'pink', 'teal', 'red', 'yellow', 'blue', 'gray']

export async function createList(name: string, color?: ListColor): Promise<ListRecord> {
  const now = Date.now()
  if (!color) {
    const count = await db.lists.filter((l) => !l.deletedAt).count()
    color = AUTO_COLORS[count % AUTO_COLORS.length] as ListColor
  }
  const list: ListRecord = {
    id: newId(),
    name: name.trim() || 'New List',
    color,
    sortOrder: now,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    dirty: 1,
  }
  await db.lists.add(list)
  return list
}

export async function updateList(
  id: string,
  patch: Partial<Pick<ListRecord, 'name' | 'color' | 'sortOrder'>>,
): Promise<void> {
  await db.transaction('rw', db.lists, async () => {
    const list = await db.lists.get(id)
    if (!list) return
    await db.lists.put({ ...list, ...patch, updatedAt: nextStamp(list), dirty: 1 })
  })
}

/** Saves a new order for the lists (only lists whose position changed are written). */
export async function reorderLists(orderedIds: string[]): Promise<void> {
  await db.transaction('rw', db.lists, async () => {
    for (const [index, id] of orderedIds.entries()) {
      const list = await db.lists.get(id)
      if (list && list.sortOrder !== index) {
        await db.lists.put({ ...list, sortOrder: index, updatedAt: nextStamp(list), dirty: 1 })
      }
    }
  })
}

/** Deletes a list. Its items (including trashed ones) move to the Inbox. */
export async function deleteList(id: string): Promise<void> {
  if (id === INBOX_ID) return
  await db.transaction('rw', db.lists, db.items, async () => {
    const list = await db.lists.get(id)
    if (!list) return
    const stamp = nextStamp(list)
    await db.lists.put({ ...list, deletedAt: stamp, updatedAt: stamp, dirty: 1 })
    const items = await db.items.where('listId').equals(id).toArray()
    for (const item of items) {
      await db.items.put({ ...item, listId: INBOX_ID, updatedAt: nextStamp(item), dirty: 1 })
    }
  })
}

/**
 * Two devices can each make a list with the same name while offline (`#movies` on the phone
 * and on the computer); after syncing there are two "Movies". This merges them into the oldest
 * one (smaller id on a tie), so every device picks the same list and the result is the same
 * wherever it runs: the others' items (trashed ones too) move into it, and the others are
 * deleted. Names match like #tags (case, spaces, - _ and accents ignored). This device never
 * makes such twins itself (the list dialog and #tags refuse them), so only sync does.
 * Returns the names of the lists that were merged.
 */
export async function mergeDuplicateLists(): Promise<string[]> {
  return db.transaction('rw', db.lists, db.items, async () => {
    const groups = new Map<string, ListRecord[]>()
    for (const list of await db.lists.toArray()) {
      if (list.deletedAt) continue
      const key = normalizeName(list.name)
      if (!key) continue
      groups.set(key, [...(groups.get(key) ?? []), list])
    }
    const merged: string[] = []
    for (const lists of groups.values()) {
      if (lists.length < 2) continue
      lists.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
      const [keep, ...others] = lists as [ListRecord, ...ListRecord[]]
      for (const other of others) {
        const items = await db.items.where('listId').equals(other.id).toArray()
        for (const item of items) {
          await db.items.put({ ...item, listId: keep.id, updatedAt: nextStamp(item), dirty: 1 })
        }
        const stamp = nextStamp(other)
        await db.lists.put({ ...other, deletedAt: stamp, updatedAt: stamp, dirty: 1 })
      }
      merged.push(keep.name)
    }
    return merged
  })
}

// ---------------------------------------------------------------- items

/** A new item with every field set. */
function makeItem(
  fields: Partial<ItemRecord> & Pick<ItemRecord, 'listId' | 'kind' | 'title'>,
): ItemRecord {
  const now = Date.now()
  return {
    id: newId(),
    body: null,
    bodyText: '',
    completed: false,
    completedAt: null,
    pinned: false,
    // Newest first: a smaller sortOrder is shown higher.
    sortOrder: -now,
    remindAt: null,
    repeat: null,
    plannedOn: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    purged: false,
    dirty: 1,
    ...fields,
  }
}

/** The + button: an empty item, to be filled in the editor. */
export async function createBlankItem(
  listId: string,
  kind: ItemKind,
  pinned = false,
): Promise<ItemRecord> {
  const item = makeItem({ listId, kind, title: '', pinned })
  await db.items.add(item)
  return item
}

/** Removes an item made with + when nothing was written in it. Returns true when removed. */
export async function discardIfBlank(id: string): Promise<boolean> {
  return db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item || item.purged || item.deletedAt) return false
    if (item.title.trim() || item.body || item.remindAt !== null) return false
    // It may already be on the server, so it is removed like any other item.
    await purgeItem(id)
    return true
  })
}

export interface CaptureResult {
  item: ItemRecord
  /** The list the item was saved to. */
  listId: string
  listName: string
  createdList: boolean
}

/**
 * Saves a quick-capture line. Returns null when there is nothing to save.
 * `defaultListId` is used when the text has no #tag, and `defaultKind` when the text
 * does not choose task or note itself.
 */
export async function captureItem(
  input: string,
  defaultListId: string = INBOX_ID,
  defaultKind: ItemKind = 'task',
  /** Chosen with the capture bar's Task / Note chip: beats everything else. */
  forcedKind: ItemKind | null = null,
  /** Must be the same as for the preview chip, so what is saved is what was shown. */
  options: CaptureOptions = {},
  /** Captured in the Today view: added to Today. */
  planToday = false,
): Promise<CaptureResult | null> {
  const parsed = parseCapture(input, new Date(), options)
  if (!parsed.title && !parsed.bodyText) return null

  return db.transaction('rw', db.lists, db.items, async () => {
    let listId = defaultListId
    let listName = 'Inbox'
    let createdList = false

    if (parsed.listTag) {
      if (normalizeName(parsed.listTag) === normalizeName('Inbox')) {
        listId = INBOX_ID
      } else {
        let list = await findListByName(parsed.listTag)
        if (!list) {
          list = await createList(tagToListName(parsed.listTag))
          createdList = true
        }
        listId = list.id
        listName = list.name
      }
    } else if (listId !== INBOX_ID) {
      const list = await db.lists.get(listId)
      if (!list || list.deletedAt) listId = INBOX_ID
      else listName = list.name
    }

    const item = makeItem({
      listId,
      kind: forcedKind ?? parsed.kind ?? defaultKind,
      title: parsed.title || 'Untitled',
      body: parsed.bodyText ? docFromText(parsed.bodyText) : null,
      bodyText: parsed.bodyText ?? '',
      pinned: parsed.pinned,
      remindAt: parsed.remindAt,
      repeat: parsed.repeat,
      plannedOn: planToday ? dayKey() : null,
    })
    await db.items.add(item)
    return { item, listId, listName, createdList }
  })
}

export type ItemPatch = Partial<
  Pick<
    ItemRecord,
    | 'title'
    | 'body'
    | 'bodyText'
    | 'listId'
    | 'pinned'
    | 'sortOrder'
    | 'completed'
    | 'remindAt'
    | 'kind'
    | 'repeat'
    | 'plannedOn'
  >
>

/** Returns the item's new `updatedAt`, or null when there was nothing to update. */
export async function updateItem(id: string, patch: ItemPatch): Promise<number | null> {
  return db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item || item.purged) return null
    const next: ItemRecord = { ...item, ...patch, updatedAt: nextStamp(item), dirty: 1 }
    // A note cannot be ticked off.
    if (next.kind === 'note') next.completed = false
    // A repeating task is not ticked off: it moves on to its next date (and out of Today).
    if (next.completed && !item.completed && next.repeat) {
      next.completed = false
      next.remindAt = nextAfterDue(next.repeat, item.remindAt, Date.now())
      next.plannedOn = null
    }
    // No reminder, no repeat.
    if (next.remindAt === null) next.repeat = null
    if (next.completed !== item.completed) {
      next.completedAt = next.completed ? Date.now() : null
    }
    await db.items.put(next)
    return next.updatedAt
  })
}

export async function setBody(id: string, body: JSONContent | null, bodyText: string) {
  return updateItem(id, { body, bodyText })
}

export async function toggleComplete(id: string): Promise<void> {
  const item = await db.items.get(id)
  if (item && item.kind === 'task') await updateItem(id, { completed: !item.completed })
}

/** Turns a task into a note or back. A ticked-off task that becomes a note is no longer ticked. */
export async function setKind(id: string, kind: ItemKind): Promise<void> {
  await updateItem(id, { kind })
}

/** `repeat` left out: a repeating reminder keeps repeating (like a snooze). */
export async function setReminder(
  id: string,
  remindAt: number | null,
  repeat?: Repeat | null,
): Promise<void> {
  await updateItem(id, repeat === undefined ? { remindAt } : { remindAt, repeat })
}

/** Adds to Today (or takes it out again). */
export async function setPlannedToday(id: string, on: boolean): Promise<void> {
  await updateItem(id, { plannedOn: on ? dayKey() : null })
}

export async function togglePin(id: string): Promise<void> {
  const item = await db.items.get(id)
  if (item) await updateItem(id, { pinned: !item.pinned })
}

export async function moveItem(id: string, listId: string): Promise<void> {
  await updateItem(id, { listId })
}

/** Places an item between two neighbours (by their sortOrder). */
export async function reorderItem(
  id: string,
  before: number | null,
  after: number | null,
): Promise<void> {
  let sortOrder: number
  if (before === null && after === null) return
  else if (before === null) sortOrder = (after as number) - 1
  else if (after === null) sortOrder = before + 1
  else sortOrder = (before + after) / 2
  await updateItem(id, { sortOrder })
}

export async function duplicateItem(id: string): Promise<ItemRecord | null> {
  const item = await db.items.get(id)
  if (!item || item.purged) return null
  const now = Date.now()
  const copy: ItemRecord = {
    ...structuredClone(item),
    id: newId(),
    title: item.title,
    completed: false,
    completedAt: null,
    sortOrder: item.sortOrder + 0.001,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    dirty: 1,
  }
  await db.items.add(copy)
  return copy
}

export async function trashItem(id: string): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item || item.deletedAt) return
    const stamp = nextStamp(item)
    await db.items.put({ ...item, deletedAt: stamp, updatedAt: stamp, dirty: 1 })
  })
}

export async function restoreItem(id: string): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item || !item.deletedAt || item.purged) return
    await db.items.put({ ...item, deletedAt: null, updatedAt: nextStamp(item), dirty: 1 })
  })
}

/** "Delete forever": wipes the content and keeps a tiny tombstone so other devices delete it too. */
export async function purgeItem(id: string): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item || item.purged) return
    const stamp = nextStamp(item)
    await db.items.put({
      ...item,
      title: '',
      body: null,
      bodyText: '',
      purged: true,
      deletedAt: item.deletedAt ?? stamp,
      updatedAt: stamp,
      dirty: 1,
    })
  })
}

export async function emptyTrash(): Promise<number> {
  const trashed = await db.items.filter((i) => !!i.deletedAt && !i.purged).toArray()
  for (const item of trashed) await purgeItem(item.id)
  return trashed.length
}

/** Permanently deletes items that have been in the Trash for more than 30 days. */
export async function purgeExpiredTrash(now = Date.now()): Promise<number> {
  const limit = now - TRASH_DAYS * DAY
  const expired = await db.items
    .filter((i) => !!i.deletedAt && !i.purged && (i.deletedAt as number) < limit)
    .toArray()
  for (const item of expired) await purgeItem(item.id)
  return expired.length
}

/** Days left before a trashed item is deleted forever. */
export function daysLeftInTrash(deletedAt: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_DAYS * DAY - now) / DAY))
}

// ---------------------------------------------------------------- several items at once

/** Applies a patch to each item, in one transaction. Returns how many items changed. */
export async function updateItems(
  changes: { id: string; patch: ItemPatch }[],
): Promise<number> {
  let n = 0
  await db.transaction('rw', db.items, async () => {
    for (const { id, patch } of changes) {
      const item = await db.items.get(id)
      if (!item || item.purged) continue
      const next: ItemRecord = { ...item, ...patch, updatedAt: nextStamp(item), dirty: 1 }
      if (next.kind === 'note') next.completed = false
      if (next.completed !== item.completed) next.completedAt = next.completed ? Date.now() : null
      await db.items.put(next)
      n++
    }
  })
  return n
}

export async function trashItems(ids: string[]): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    for (const id of ids) await trashItem(id)
  })
}

export async function restoreItems(ids: string[]): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    for (const id of ids) await restoreItem(id)
  })
}

export async function purgeItems(ids: string[]): Promise<void> {
  await db.transaction('rw', db.items, async () => {
    for (const id of ids) await purgeItem(id)
  })
}

/** Saves what another app shared with My Notes as a note in the Inbox. */
export async function addSharedItem(fields: {
  title: string
  body: JSONContent | null
  bodyText: string
}): Promise<ItemRecord> {
  const item = makeItem({ listId: INBOX_ID, kind: 'note', ...fields })
  await db.items.add(item)
  return item
}
