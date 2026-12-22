import type { ItemRecord } from '@/db/types'

/** How lists are ordered (Settings: the sort button in a list's header). */
export type SortBy = 'updated' | 'created' | 'title' | 'reminder' | 'manual'

export const SORT_CHOICES: { id: SortBy; label: string }[] = [
  { id: 'updated', label: 'Last updated' },
  { id: 'created', label: 'Date created' },
  { id: 'title', label: 'Title (A–Z)' },
  { id: 'reminder', label: 'Reminder date' },
  { id: 'manual', label: 'Manual (drag to reorder)' },
]

export const isSortBy = (v: unknown): v is SortBy => SORT_CHOICES.some((c) => c.id === v)

const titleOrder = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })

function compare(sort: SortBy): (a: ItemRecord, b: ItemRecord) => number {
  switch (sort) {
    case 'updated':
      return (a, b) => b.updatedAt - a.updatedAt
    case 'created':
      return (a, b) => b.createdAt - a.createdAt
    case 'title':
      // Untitled ones last.
      return (a, b) =>
        Number(!a.title.trim()) - Number(!b.title.trim()) ||
        titleOrder.compare(a.title.trim(), b.title.trim()) ||
        b.updatedAt - a.updatedAt
    case 'reminder':
      // Soonest reminder first; items without one after them, newest edit first.
      return (a, b) =>
        (a.remindAt ?? Infinity) - (b.remindAt ?? Infinity) || b.updatedAt - a.updatedAt
    case 'manual':
      return (a, b) => a.sortOrder - b.sortOrder || b.createdAt - a.createdAt
  }
}

/** Open items in the chosen order, pinned ones first. */
export function sortItems(items: ItemRecord[], sort: SortBy): ItemRecord[] {
  const by = compare(sort)
  return [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || by(a, b))
}
