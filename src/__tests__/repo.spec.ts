import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import * as repo from '@/db/repo'
import { mergeRecords } from '@/db/merge'
import { exportAll, importBackup } from '@/db/backup'
import { INBOX_ID } from '@/db/types'

beforeEach(async () => {
  await db.lists.clear()
  await db.items.clear()
  await db.meta.clear()
})

describe('capture', () => {
  it('saves to the Inbox by default', async () => {
    const r = await repo.captureItem('Buy milk')
    expect(r?.listId).toBe(INBOX_ID)
    const saved = await db.items.get(r!.item.id)
    expect(saved).toMatchObject({ title: 'Buy milk', dirty: 1, completed: false })
  })

  it('creates the list from #tag once, then reuses it', async () => {
    const a = await repo.captureItem('Dune 3 #movies')
    const b = await repo.captureItem('Arrival #Movies')
    expect(a?.createdList).toBe(true)
    expect(b?.createdList).toBe(false)
    expect(a?.listId).toBe(b?.listId)
    const lists = await db.lists.toArray()
    expect(lists.map((l) => l.name)).toEqual(['Movies'])
  })

  it('#inbox goes to the Inbox', async () => {
    const r = await repo.captureItem('x #inbox', 'some-list')
    expect(r?.listId).toBe(INBOX_ID)
  })

  it('uses the current list when there is no tag', async () => {
    const list = await repo.createList('Work')
    const r = await repo.captureItem('Report', list.id)
    expect(r?.listId).toBe(list.id)
  })

  it('pins and adds a body', async () => {
    const r = await repo.captureItem('Trip ! // beach')
    expect(r?.item.pinned).toBe(true)
    expect(r?.item.bodyText).toBe('beach')
    expect(r?.item.body?.type).toBe('doc')
  })

  it('ignores empty input', async () => {
    expect(await repo.captureItem('   ')).toBeNull()
    expect(await repo.captureItem('#movies')).toBeNull()
  })
})

describe('lists and items', () => {
  it('moves items to the Inbox when a list is deleted', async () => {
    const r = await repo.captureItem('Dune #movies')
    await repo.deleteList(r!.listId)
    const list = await db.lists.get(r!.listId)
    expect(list?.deletedAt).not.toBeNull()
    expect((await db.items.get(r!.item.id))?.listId).toBe(INBOX_ID)
  })

  it('ticks off and records the completion time', async () => {
    const r = await repo.captureItem('Task')
    await repo.toggleComplete(r!.item.id)
    const done = await db.items.get(r!.item.id)
    expect(done?.completed).toBe(true)
    expect(done?.completedAt).toBeTypeOf('number')
    await repo.toggleComplete(r!.item.id)
    expect((await db.items.get(r!.item.id))?.completedAt).toBeNull()
  })

  it('always increases updatedAt', async () => {
    const r = await repo.captureItem('Task')
    await db.items.update(r!.item.id, { updatedAt: Date.now() + 60_000 })
    const before = (await db.items.get(r!.item.id))!.updatedAt
    await repo.togglePin(r!.item.id)
    expect((await db.items.get(r!.item.id))!.updatedAt).toBeGreaterThan(before)
  })

  it('duplicates an item', async () => {
    const r = await repo.captureItem('Task // details')
    const copy = await repo.duplicateItem(r!.item.id)
    expect(copy?.id).not.toBe(r!.item.id)
    expect(copy?.bodyText).toBe('details')
  })

  it('reorders between neighbours', async () => {
    const r = await repo.captureItem('Task')
    await repo.reorderItem(r!.item.id, 1, 2)
    expect((await db.items.get(r!.item.id))?.sortOrder).toBe(1.5)
  })

  it('trash, restore and delete forever', async () => {
    const r = await repo.captureItem('Task // secret')
    await repo.trashItem(r!.item.id)
    expect((await db.items.get(r!.item.id))?.deletedAt).toBeTypeOf('number')
    await repo.restoreItem(r!.item.id)
    expect((await db.items.get(r!.item.id))?.deletedAt).toBeNull()
    await repo.trashItem(r!.item.id)
    await repo.purgeItem(r!.item.id)
    const gone = await db.items.get(r!.item.id)
    expect(gone).toMatchObject({ purged: true, title: '', bodyText: '', body: null })
  })

  it('purges items older than 30 days from the Trash', async () => {
    const old = await repo.captureItem('Old')
    const fresh = await repo.captureItem('Fresh')
    await repo.trashItem(old!.item.id)
    await repo.trashItem(fresh!.item.id)
    await db.items.update(old!.item.id, { deletedAt: Date.now() - 31 * 86_400_000 })
    expect(await repo.purgeExpiredTrash()).toBe(1)
    expect((await db.items.get(old!.item.id))?.purged).toBe(true)
    expect((await db.items.get(fresh!.item.id))?.purged).toBe(false)
    expect(repo.daysLeftInTrash(Date.now())).toBe(30)
  })
})

describe('merge (most recent edit wins)', () => {
  it('accepts newer remote copies and keeps newer local ones', async () => {
    const r = await repo.captureItem('Local title')
    const local = (await db.items.get(r!.item.id))!
    const older = { ...local, title: 'Older remote', updatedAt: local.updatedAt - 10 }
    await mergeRecords([], [older], 0)
    expect((await db.items.get(local.id))?.title).toBe('Local title')

    const newer = { ...local, title: 'Newer remote', updatedAt: local.updatedAt + 10 }
    await mergeRecords([], [newer], 0)
    const merged = await db.items.get(local.id)
    expect(merged?.title).toBe('Newer remote')
    expect(merged?.dirty).toBe(0)
  })
})

describe('backup', () => {
  it('exports and imports everything', async () => {
    await repo.captureItem('Dune #movies')
    await repo.captureItem('Milk // oat')
    const file = await exportAll()
    expect(file.items).toHaveLength(2)
    expect(file.lists).toHaveLength(1)

    await db.items.clear()
    await db.lists.clear()
    const result = await importBackup(JSON.stringify(file))
    expect(result).toEqual({ lists: 1, items: 2 })
    // Importing again changes nothing.
    expect(await importBackup(JSON.stringify(file))).toEqual({ lists: 0, items: 0 })
  })

  it('rejects other files', async () => {
    await expect(importBackup('nope')).rejects.toThrow('not valid JSON')
    await expect(importBackup('{"a":1}')).rejects.toThrow('not a My Notes backup')
  })
})
