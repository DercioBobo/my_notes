/**
 * The sync algorithm, independent of Supabase so it can be unit-tested.
 *
 * Push: every local record with `dirty = 1` is upserted. The server keeps the copy with the
 *       newest `updated_at` (a database trigger ignores older writes), then the local record
 *       is marked clean if it was not edited again in the meantime.
 * Pull: the server gives every write an increasing number (`seq`). Each device remembers the
 *       highest `seq` it has seen and asks only for newer rows. Incoming rows are merged with
 *       "most recent edit wins".
 */
import { db, getMeta, setMeta } from '@/db/db'
import { mergeRecords } from '@/db/merge'
import type { ItemRecord, ListRecord } from '@/db/types'
import {
  itemFromRemote,
  itemToRemote,
  listFromRemote,
  listToRemote,
  type RemoteItem,
  type RemoteList,
} from './mapping'

export type TableName = 'lists' | 'items'

export interface RemoteApi {
  upsert(table: TableName, rows: (RemoteList | RemoteItem)[]): Promise<void>
  /** Rows with seq > `afterSeq`, ordered by seq ascending, at most `limit`. */
  pullSince(table: TableName, afterSeq: number, limit: number): Promise<(RemoteList | RemoteItem)[]>
}

const PUSH_CHUNK = 200
const PULL_PAGE = 500
/** Re-read a few recent changes every time, in case two writes committed out of order. */
const PULL_OVERLAP = 50

const cursorKey = (table: TableName) => `sync:seq:${table}`

export async function pushChanges(remote: RemoteApi, userId: string): Promise<number> {
  let pushed = 0

  const lists = await db.lists.where('dirty').equals(1).toArray()
  for (let i = 0; i < lists.length; i += PUSH_CHUNK) {
    const chunk = lists.slice(i, i + PUSH_CHUNK)
    await remote.upsert(
      'lists',
      chunk.map((l) => listToRemote(l, userId)),
    )
    await markClean('lists', chunk)
    pushed += chunk.length
  }

  const items = await db.items.where('dirty').equals(1).toArray()
  for (let i = 0; i < items.length; i += PUSH_CHUNK) {
    const chunk = items.slice(i, i + PUSH_CHUNK)
    await remote.upsert(
      'items',
      chunk.map((it) => itemToRemote(it, userId)),
    )
    await markClean('items', chunk)
    pushed += chunk.length
  }
  return pushed
}

async function markClean(table: TableName, sent: (ListRecord | ItemRecord)[]) {
  const t = table === 'lists' ? db.lists : db.items
  await db.transaction('rw', t, async () => {
    for (const row of sent) {
      const current = await t.get(row.id)
      // Only if nothing changed since we read it; otherwise it stays dirty for the next push.
      if (current && current.dirty && current.updatedAt === row.updatedAt) {
        await t.update(row.id, { dirty: 0 })
      }
    }
  })
}

export async function pullChanges(remote: RemoteApi): Promise<number> {
  let received = 0
  for (const table of ['lists', 'items'] as const) {
    const saved = (await getMeta<number>(cursorKey(table))) ?? 0
    let cursor = saved
    let after = Math.max(0, saved - PULL_OVERLAP)
    for (;;) {
      const rows = await remote.pullSince(table, after, PULL_PAGE)
      if (!rows.length) break
      if (table === 'lists') {
        await mergeRecords((rows as RemoteList[]).map(listFromRemote), [], 0)
      } else {
        await mergeRecords([], (rows as RemoteItem[]).map(itemFromRemote), 0)
      }
      received += rows.length
      after = Number(rows[rows.length - 1]!.seq ?? after)
      cursor = Math.max(cursor, after)
      if (rows.length < PULL_PAGE) break
    }
    if (cursor !== saved) await setMeta(cursorKey(table), cursor)
  }
  return received
}

/** Forget sync progress (used on sign-out, so the next account starts fresh). */
export async function resetSyncState(): Promise<void> {
  await db.meta.bulkDelete([cursorKey('lists'), cursorKey('items')])
}
