import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import * as repo from '@/db/repo'
import { INBOX_ID } from '@/db/types'

beforeEach(async () => {
  await db.lists.clear()
  await db.items.clear()
  await db.meta.clear()
})

async function make(...titles: string[]) {
  const out = []
  for (const t of titles) out.push((await repo.captureItem(t, INBOX_ID))!.item)
  return out
}

describe('several items at once', () => {
  it('changes each item and marks it for sync', async () => {
    const [a, b] = await make('one', 'two')
    await db.items.toCollection().modify({ dirty: 0 })
    const n = await repo.updateItems([
      { id: a!.id, patch: { pinned: true } },
      { id: b!.id, patch: { completed: true } },
    ])
    expect(n).toBe(2)
    const [a2, b2] = [await db.items.get(a!.id), await db.items.get(b!.id)]
    expect(a2?.pinned).toBe(true)
    expect(a2?.dirty).toBe(1)
    expect(a2!.updatedAt).toBeGreaterThan(a!.updatedAt)
    expect(b2?.completed).toBe(true)
    expect(b2?.completedAt).toBeTypeOf('number')
  })

  it('keeps the note rule: a note is never ticked off', async () => {
    const [a] = await make('done task')
    await repo.updateItem(a!.id, { completed: true })
    await repo.updateItems([{ id: a!.id, patch: { kind: 'note' } }])
    const a2 = await db.items.get(a!.id)
    expect(a2?.kind).toBe('note')
    expect(a2?.completed).toBe(false)
    expect(a2?.completedAt).toBeNull()
  })

  it('skips items that were deleted forever', async () => {
    const [a, b] = await make('gone', 'here')
    await repo.purgeItem(a!.id)
    const n = await repo.updateItems([
      { id: a!.id, patch: { pinned: true } },
      { id: b!.id, patch: { pinned: true } },
      { id: 'missing', patch: { pinned: true } },
    ])
    expect(n).toBe(1)
    expect((await db.items.get(a!.id))?.pinned).toBe(false)
  })

  it('moves to Trash, restores, and deletes forever together', async () => {
    const items = await make('a', 'b', 'c')
    const ids = items.map((i) => i.id)
    await repo.trashItems(ids)
    expect((await db.items.bulkGet(ids)).every((i) => i?.deletedAt)).toBe(true)
    await repo.restoreItems(ids.slice(0, 2))
    const after = await db.items.bulkGet(ids)
    expect(after.map((i) => !!i?.deletedAt)).toEqual([false, false, true])
    await repo.purgeItems([ids[2]!])
    const c = await db.items.get(ids[2]!)
    expect(c?.purged).toBe(true)
    expect(c?.title).toBe('')
  })

  it('undo puts the old values back', async () => {
    const [a, b] = await make('x #work', 'y')
    const before = [await db.items.get(a!.id), await db.items.get(b!.id)]
    await repo.updateItems([
      { id: a!.id, patch: { listId: INBOX_ID } },
      { id: b!.id, patch: { listId: INBOX_ID, pinned: true } },
    ])
    await repo.updateItems([
      { id: a!.id, patch: { listId: before[0]!.listId } },
      { id: b!.id, patch: { listId: before[1]!.listId, pinned: before[1]!.pinned } },
    ])
    expect((await db.items.get(a!.id))?.listId).toBe(before[0]!.listId)
    expect((await db.items.get(b!.id))?.pinned).toBe(false)
  })
})
