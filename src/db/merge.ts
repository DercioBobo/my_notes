import type { Table } from 'dexie'
import { db } from './db'
import type { ItemRecord, ListRecord, SyncFields } from './types'

/** "Most recent edit wins": accept the incoming copy only when it is strictly newer. */
export function isNewer(incoming: { updatedAt: number }, local?: { updatedAt: number }): boolean {
  return !local || incoming.updatedAt > local.updatedAt
}

async function mergeInto<T extends SyncFields>(
  table: Table<T, string>,
  incoming: T[],
  dirty: 0 | 1,
): Promise<number> {
  if (!incoming.length) return 0
  const existing = await table.bulkGet(incoming.map((r) => r.id))
  const accepted: T[] = []
  incoming.forEach((record, i) => {
    if (isNewer(record, existing[i])) accepted.push({ ...record, dirty })
  })
  if (accepted.length) await table.bulkPut(accepted)
  return accepted.length
}

/**
 * Merges records coming from another device or a backup file.
 * `dirty` = 0 for records pulled from the server, 1 for imported records (so they get pushed).
 */
export async function mergeRecords(
  lists: ListRecord[],
  items: ItemRecord[],
  dirty: 0 | 1,
): Promise<{ lists: number; items: number }> {
  return db.transaction('rw', db.lists, db.items, async () => ({
    lists: await mergeInto(db.lists, lists, dirty),
    items: await mergeInto(db.items, items, dirty),
  }))
}
