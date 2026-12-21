import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { db } from '@/db/db'
import * as repo from '@/db/repo'
import { INBOX_ID } from '@/db/types'
import { useTabsStore } from '@/stores/tabs'
import { newToken, shareUrl } from '@/lib/share'

beforeEach(async () => {
  await db.items.clear()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('items made with +', () => {
  it('are removed when nothing was written', async () => {
    const item = await repo.createBlankItem(INBOX_ID, 'note')
    expect(await repo.discardIfBlank(item.id)).toBe(true)
    // The tombstone syncs, in case the empty item was already uploaded.
    expect(await db.items.get(item.id)).toMatchObject({ purged: true, dirty: 1 })
  })

  it('stay when they have a title, a note or a reminder', async () => {
    for (const patch of [
      { title: 'x' },
      { body: { type: 'doc' }, bodyText: '' },
      { remindAt: Date.now() + 1000 },
    ]) {
      const item = await repo.createBlankItem(INBOX_ID, 'task')
      await repo.updateItem(item.id, patch)
      expect(await repo.discardIfBlank(item.id)).toBe(false)
    }
  })
})

describe('tabs', () => {
  it('a normal open replaces the current tab, a new tab goes next to it', () => {
    const t = useTabsStore()
    t.show('a')
    t.show('b')
    expect(t.ids).toEqual(['b'])
    t.openNew('c')
    t.show('b')
    t.openNew('d')
    expect(t.ids).toEqual(['b', 'd', 'c'])
    t.show('c') // already open: goes there
    expect(t.ids).toEqual(['b', 'd', 'c'])
    expect(t.active).toBe('c')
  })

  it('closing shows the neighbour; missing items disappear', () => {
    const t = useTabsStore()
    for (const id of ['a', 'b', 'c']) t.openNew(id)
    expect(t.close('c')).toBe('b')
    expect(t.close('a')).toBe('b')
    t.openNew('x')
    t.prune((id) => id === 'x')
    expect(t.ids).toEqual(['x'])
    expect(t.close('x')).toBeNull()
  })
})

describe('share links', () => {
  it('have a long, URL-safe token after the #', () => {
    const token = newToken()
    expect(token).toMatch(/^[\w-]{32}$/)
    expect(newToken()).not.toBe(token)
    expect(new URL(shareUrl(token)).hash).toBe('#' + token)
  })
})
