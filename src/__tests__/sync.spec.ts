import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import * as repo from '@/db/repo'
import { pullChanges, pushChanges, type RemoteApi, type TableName } from '@/sync/core'
import type { RemoteItem, RemoteList } from '@/sync/mapping'
import { isSecretKey } from '@/sync/supabase'

type Row = (RemoteList | RemoteItem) & { seq: number }

/** In-memory stand-in for Postgres + the "newest updated_at wins" trigger. */
class FakeServer implements RemoteApi {
  seq = 0
  tables: Record<TableName, Map<string, Row>> = { lists: new Map(), items: new Map() }
  failNext = false

  async upsert(table: TableName, rows: (RemoteList | RemoteItem)[]) {
    if (this.failNext) {
      this.failNext = false
      throw new Error('network down')
    }
    for (const row of rows) {
      const old = this.tables[table].get(row.id)
      if (old && row.updated_at < old.updated_at) continue // trigger skips older writes
      this.tables[table].set(row.id, { ...structuredClone(row), seq: ++this.seq })
    }
  }

  async pullSince(table: TableName, afterSeq: number, limit: number) {
    return [...this.tables[table].values()]
      .filter((r) => r.seq > afterSeq)
      .sort((a, b) => a.seq - b.seq)
      .slice(0, limit)
      .map((r) => structuredClone(r))
  }
}

/** Simulates a second device by swapping the local database contents. */
async function snapshot() {
  return {
    lists: await db.lists.toArray(),
    items: await db.items.toArray(),
    meta: await db.meta.toArray(),
  }
}
async function restore(s: Awaited<ReturnType<typeof snapshot>>) {
  await db.lists.clear()
  await db.items.clear()
  await db.meta.clear()
  await db.lists.bulkPut(s.lists)
  await db.items.bulkPut(s.items)
  await db.meta.bulkPut(s.meta)
}
const empty = { lists: [], items: [], meta: [] }

beforeEach(async () => {
  await restore(empty)
})

describe('sync', () => {
  it('pushes local changes and marks them clean', async () => {
    const server = new FakeServer()
    await repo.captureItem('Dune #movies')
    expect(await pushChanges(server, 'u1')).toBe(2)
    expect(server.tables.items.size).toBe(1)
    expect(server.tables.lists.size).toBe(1)
    expect(await db.items.where('dirty').equals(1).count()).toBe(0)
    expect(await pushChanges(server, 'u1')).toBe(0)
  })

  it('keeps records dirty when the push fails (offline)', async () => {
    const server = new FakeServer()
    await repo.captureItem('Offline item')
    server.failNext = true
    await expect(pushChanges(server, 'u1')).rejects.toThrow('network down')
    expect(await db.items.where('dirty').equals(1).count()).toBe(1)
    await pushChanges(server, 'u1')
    expect(server.tables.items.size).toBe(1)
  })

  it('moves changes from device A to device B', async () => {
    const server = new FakeServer()
    // Device A
    const r = await repo.captureItem('Shared item #work // details')
    await pushChanges(server, 'u1')
    const deviceA = await snapshot()

    // Device B starts empty and pulls
    await restore(empty)
    expect(await pullChanges(server)).toBe(2)
    const onB = await db.items.get(r!.item.id)
    expect(onB).toMatchObject({ title: 'Shared item', bodyText: 'details', dirty: 0 })
    expect((await db.lists.toArray()).map((l) => l.name)).toEqual(['Work'])

    // B edits, pushes; A pulls and sees it
    await repo.updateItem(r!.item.id, { title: 'Edited on B' })
    await pushChanges(server, 'u1')
    await restore(deviceA)
    await pullChanges(server)
    expect((await db.items.get(r!.item.id))?.title).toBe('Edited on B')
  })

  it('most recent edit wins when both devices edit the same item', async () => {
    const server = new FakeServer()
    const r = await repo.captureItem('Original')
    const id = r!.item.id
    await pushChanges(server, 'u1')
    const base = await snapshot()

    // Device B edits later (newer timestamp) but syncs first.
    await db.items.update(id, { title: 'B (newer)', updatedAt: Date.now() + 2000, dirty: 1 })
    await pushChanges(server, 'u1')
    const deviceB = await snapshot()

    // Device A edited earlier, offline, and syncs after.
    await restore(base)
    await db.items.update(id, { title: 'A (older)', updatedAt: Date.now() + 1000, dirty: 1 })
    await pushChanges(server, 'u1') // server ignores the older write
    await pullChanges(server)
    expect((await db.items.get(id))?.title).toBe('B (newer)')
    expect((server.tables.items.get(id) as RemoteItem | undefined)?.title).toBe('B (newer)')

    await restore(deviceB)
    await pullChanges(server)
    expect((await db.items.get(id))?.title).toBe('B (newer)')
  })

  it('does not overwrite a newer local edit with an older remote copy', async () => {
    const server = new FakeServer()
    const r = await repo.captureItem('Mine')
    await pushChanges(server, 'u1')
    await repo.updateItem(r!.item.id, { title: 'Local newer, not pushed' })
    await pullChanges(server)
    const local = await db.items.get(r!.item.id)
    expect(local).toMatchObject({ title: 'Local newer, not pushed', dirty: 1 })
  })

  it('syncs deletions (trash, delete forever, deleted lists)', async () => {
    const server = new FakeServer()
    const a = await repo.captureItem('Keep #movies')
    const b = await repo.captureItem('Purge me')
    await pushChanges(server, 'u1')
    const deviceA = await snapshot()

    await restore(empty)
    await pullChanges(server)
    await repo.purgeItem(b!.item.id)
    await repo.deleteList(a!.listId)
    await pushChanges(server, 'u1')

    await restore(deviceA)
    await pullChanges(server)
    expect((await db.items.get(b!.item.id))?.purged).toBe(true)
    expect((await db.lists.get(a!.listId))?.deletedAt).not.toBeNull()
    expect((await db.items.get(a!.item.id))?.listId).toBe('inbox')
  })

  it('pages through many changes and remembers its position', async () => {
    const server = new FakeServer()
    for (let i = 0; i < 620; i++) await repo.captureItem(`Item ${i}`)
    await pushChanges(server, 'u1')
    await restore(empty)
    expect(await pullChanges(server)).toBe(620)
    expect(await db.items.count()).toBe(620)
    // Only the small overlap is read again next time.
    expect(await pullChanges(server)).toBeLessThanOrEqual(50)
  })
})

describe('key safety', () => {
  const jwt = (role: string) =>
    ['e30', btoa(JSON.stringify({ role })).replace(/=+$/, ''), 'sig'].join('.')

  it('detects secret keys', () => {
    expect(isSecretKey(jwt('service_role'))).toBe(true)
    expect(isSecretKey('sb_secret_abc')).toBe(true)
    expect(isSecretKey(jwt('anon'))).toBe(false)
    expect(isSecretKey('sb_publishable_abc')).toBe(false)
  })
})
