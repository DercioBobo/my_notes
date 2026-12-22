import Dexie, { type Table } from 'dexie'
import type { ItemRecord, ListRecord, MetaRecord } from './types'

export class NotesDB extends Dexie {
  // Ids are always generated on the device, so inserts include the key.
  lists!: Table<ListRecord, string>
  items!: Table<ItemRecord, string>
  meta!: Table<MetaRecord, string>

  constructor(name = 'my-notes') {
    super(name)
    this.version(1).stores({
      lists: 'id, dirty, updatedAt',
      items: 'id, listId, dirty, updatedAt, deletedAt',
      meta: 'key',
    })
    // v2: items are tasks or notes. Everything saved before was a task.
    // Only the local copy changes (no `dirty`), so the upgrade does not re-upload every item.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('items')
          .toCollection()
          .modify((item: { kind?: string }) => {
            if (item.kind !== 'note') item.kind = 'task'
          }),
      )
    // v3: repeating reminders and Today. Again only the local copy changes.
    this.version(3)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('items')
          .toCollection()
          .modify((item: { repeat?: unknown; plannedOn?: unknown }) => {
            if (item.repeat === undefined) item.repeat = null
            if (item.plannedOn === undefined) item.plannedOn = null
          }),
      )
  }
}

export const db = new NotesDB()

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key)
  return row?.value as T | undefined
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  await db.meta.put({ key, value })
}
