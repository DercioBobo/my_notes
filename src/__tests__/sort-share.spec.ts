import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { sortItems } from '@/lib/sortItems'
import type { ItemRecord } from '@/db/types'
import ItemRow from '@/components/ItemRow.vue'
import { useSharesStore } from '@/stores/shares'
import { useUiStore } from '@/stores/ui'

const item = (p: Partial<ItemRecord>): ItemRecord => ({
  id: p.title ?? Math.random().toString(36).slice(2),
  listId: 'inbox',
  kind: 'task',
  title: 't',
  body: null,
  bodyText: '',
  completed: false,
  completedAt: null,
  pinned: false,
  sortOrder: 0,
  remindAt: null,
  repeat: null,
  plannedOn: null,
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
  purged: false,
  dirty: 0,
  ...p,
})

describe('sorting', () => {
  const a = item({ title: 'banana', createdAt: 1, updatedAt: 30, sortOrder: 2, remindAt: 500 })
  const b = item({ title: 'Apple', createdAt: 3, updatedAt: 10, sortOrder: 1 })
  const c = item({ title: 'item 10', createdAt: 2, updatedAt: 20, sortOrder: 3, remindAt: 100 })
  const d = item({ title: 'item 9', createdAt: 4, updatedAt: 5, sortOrder: 0 })
  const titles = (sort: Parameters<typeof sortItems>[1]) =>
    sortItems([a, b, c, d], sort).map((i) => i.title)

  it('last updated first', () =>
    expect(titles('updated')).toEqual(['banana', 'item 10', 'Apple', 'item 9']))
  it('newest created first', () =>
    expect(titles('created')).toEqual(['item 9', 'Apple', 'item 10', 'banana']))
  it('by title, ignoring case, numbers in number order', () =>
    expect(titles('title')).toEqual(['Apple', 'banana', 'item 9', 'item 10']))
  it('soonest reminder first, then the rest', () =>
    expect(titles('reminder')).toEqual(['item 10', 'banana', 'Apple', 'item 9']))
  it('manual: the dragged order', () =>
    expect(titles('manual')).toEqual(['item 9', 'Apple', 'banana', 'item 10']))

  it('pinned stay on top in every order', () => {
    const pinned = item({ title: 'zz pinned', pinned: true, updatedAt: 0, createdAt: 0 })
    for (const s of ['updated', 'created', 'title', 'reminder', 'manual'] as const) {
      expect(sortItems([a, b, pinned], s)[0]!.title).toBe('zz pinned')
    }
  })

  it('untitled items go last by title', () => {
    expect(sortItems([item({ title: '' }), b], 'title').map((i) => i.title)).toEqual(['Apple', ''])
  })
})

describe('rows of shared items', () => {
  async function row(shared: boolean) {
    setActivePinia(createPinia())
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', name: 'list', component: { template: '<div/>' } }],
    })
    await router.push('/list/inbox')
    if (shared) {
      // As loaded from the server.
      ;(useSharesStore() as unknown as { byItem: Map<string, unknown> }).byItem.set('Trip', {
        itemId: 'Trip',
        token: 'abc',
        canEdit: true,
      })
    }
    return mount(ItemRow, {
      props: { item: item({ title: 'Trip' }), selected: false, active: false },
      global: { plugins: [router] },
    })
  }

  it('show a link icon that opens the share dialog', async () => {
    const w = await row(true)
    const icon = w.find('[data-shared]')
    expect(icon.exists()).toBe(true)
    expect(icon.attributes('aria-label')).toContain('can edit')
    await icon.trigger('click')
    expect(useUiStore().shareFor).toBe('Trip')
    expect(w.emitted('open')).toBeUndefined() // the row itself did not open
  })

  it('others have none', async () => {
    expect((await row(false)).find('[data-shared]').exists()).toBe(false)
  })
})
