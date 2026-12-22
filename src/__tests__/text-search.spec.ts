import { describe, expect, it } from 'vitest'
import { docFromText, normalizeName, snippet, tagToListName, textFromDoc } from '@/lib/text'
import { highlight, searchItems } from '@/lib/search'
import type { ItemRecord } from '@/db/types'

function item(partial: Partial<ItemRecord>): ItemRecord {
  return {
    id: Math.random().toString(36),
    listId: 'inbox',
    kind: 'task',
    title: '',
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
    ...partial,
  }
}

describe('text helpers', () => {
  it('normalizes names', () => {
    expect(normalizeName('Work Stuff')).toBe('workstuff')
    expect(normalizeName('#work-stuff')).toBe('workstuff')
    expect(normalizeName('Café')).toBe('cafe')
  })

  it('turns tags into list names', () => {
    expect(tagToListName('movies')).toBe('Movies')
    expect(tagToListName('to_watch')).toBe('To watch')
  })

  it('round-trips plain text through a doc', () => {
    expect(textFromDoc(docFromText('one\ntwo'))).toBe('one\ntwo')
  })

  it('reads text from nested lists', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'Title' }] },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'eggs' }] }],
            },
          ],
        },
      ],
    }
    expect(textFromDoc(doc)).toBe('Title\neggs')
  })

  it('makes short snippets', () => {
    expect(snippet('a\n  b')).toBe('a b')
    expect(snippet('x'.repeat(200), 10)).toHaveLength(10)
  })
})

describe('searchItems', () => {
  const items = [
    item({ title: 'Dune Part Three', listId: 'movies' }),
    item({ title: 'Buy milk', bodyText: 'oat milk, 2 litres' }),
    item({ title: 'Café visit' }),
    item({ title: 'Old dune poster', deletedAt: 1 }),
  ]
  const listName = (i: ItemRecord) => (i.listId === 'movies' ? 'Movies' : 'Inbox')

  it('finds by title, body, accents and list name', () => {
    expect(searchItems(items, 'dune', listName).map((h) => h.item.title)).toEqual([
      'Dune Part Three',
    ])
    expect(searchItems(items, 'oat', listName)[0]?.item.title).toBe('Buy milk')
    expect(searchItems(items, 'cafe', listName)[0]?.item.title).toBe('Café visit')
    expect(searchItems(items, 'movies three', listName)).toHaveLength(1)
  })

  it('requires every word to match and skips the trash', () => {
    expect(searchItems(items, 'dune milk', listName)).toHaveLength(0)
    expect(searchItems(items, 'poster', listName)).toHaveLength(0)
    expect(searchItems(items, '   ', listName)).toHaveLength(0)
  })

  it('highlights matches', () => {
    expect(highlight('Buy milk', 'mil')).toEqual([
      { text: 'Buy ', match: false },
      { text: 'mil', match: true },
      { text: 'k', match: false },
    ])
  })
})
