import type { JSONContent } from '@tiptap/vue-3'
import type { Repeat } from '@/lib/repeat'

/** Milliseconds since the Unix epoch. */
export type Ms = number

/** The built-in Inbox. It is not stored as a row; every device knows it by this fixed id. */
export const INBOX_ID = 'inbox'

export const LIST_COLORS = [
  'blue',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'purple',
  'pink',
  'gray',
] as const
export type ListColor = (typeof LIST_COLORS)[number]

/** Fields every synced record has. */
export interface SyncFields {
  id: string
  createdAt: Ms
  /** Last local or remote edit. Used for "most recent edit wins". */
  updatedAt: Ms
  /** 1 when the record has local changes that are not yet pushed to Supabase. */
  dirty: 0 | 1
}

export interface ListRecord extends SyncFields {
  name: string
  color: ListColor
  sortOrder: number
  /** Lists are soft-deleted (tombstone) so the deletion can sync. */
  deletedAt: Ms | null
}

/** A task can be ticked off; a note cannot. */
export type ItemKind = 'task' | 'note'
export const ITEM_KINDS: readonly ItemKind[] = ['task', 'note']

export interface ItemRecord extends SyncFields {
  listId: string
  kind: ItemKind
  title: string
  /** Rich text body as TipTap JSON, or null for a simple one-line item. */
  body: JSONContent | null
  /** Plain-text copy of the body, used for search and previews. */
  bodyText: string
  completed: boolean
  completedAt: Ms | null
  pinned: boolean
  sortOrder: number
  /** Reminder time, or null. Works on tasks and notes. */
  remindAt: Ms | null
  /** Repeating reminder (remindAt is then the next time), or null. */
  repeat: Repeat | null
  /** Added to Today on this local date ('YYYY-MM-DD'), or null. */
  plannedOn: string | null
  /** Set when the item is in the Trash. */
  deletedAt: Ms | null
  /** "Delete forever": content is wiped and the row stays as a tombstone so the deletion syncs. */
  purged: boolean
}

export type ViewId = 'today' | 'all' | 'scheduled' | 'pinned' | 'tasks' | 'notes' | 'completed' | 'trash'

export type Scope = { kind: 'list'; id: string } | { kind: 'view'; id: ViewId }

export interface MetaRecord {
  key: string
  value: unknown
}
