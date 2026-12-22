import { cleanRepeat } from '@/lib/repeat'
import { LIST_COLORS, type ItemRecord, type ListColor, type ListRecord } from '@/db/types'

/** Row shapes in Postgres (snake_case). `seq` is assigned by the server on every write. */
export interface RemoteList {
  user_id?: string
  id: string
  name: string
  color: string
  sort_order: number
  created_at: number
  updated_at: number
  deleted_at: number | null
  seq?: number
}

export interface RemoteItem {
  user_id?: string
  id: string
  list_id: string
  /** 'task' or 'note'. Older rows have the column default 'task'. */
  kind?: string
  title: string
  body: ItemRecord['body']
  body_text: string
  completed: boolean
  completed_at: number | null
  pinned: boolean
  sort_order: number
  remind_at: number | null
  /** Added with repeating reminders; older rows have null. */
  repeat?: unknown
  planned_on?: string | null
  created_at: number
  updated_at: number
  deleted_at: number | null
  purged: boolean
  seq?: number
}

// Postgres bigint columns may arrive as strings; normalise everything to numbers.
const n = (v: unknown): number => (typeof v === 'string' ? Number(v) : (v as number))
const nn = (v: unknown): number | null => (v === null || v === undefined ? null : n(v))

export function listToRemote(l: ListRecord, userId: string): RemoteList {
  return {
    user_id: userId,
    id: l.id,
    name: l.name,
    color: l.color,
    sort_order: l.sortOrder,
    created_at: l.createdAt,
    updated_at: l.updatedAt,
    deleted_at: l.deletedAt,
  }
}

export function listFromRemote(r: RemoteList): ListRecord {
  return {
    id: r.id,
    name: r.name,
    color: LIST_COLORS.includes(r.color as ListColor) ? (r.color as ListColor) : 'blue',
    sortOrder: n(r.sort_order),
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
    deletedAt: nn(r.deleted_at),
    dirty: 0,
  }
}

export function itemToRemote(i: ItemRecord, userId: string): RemoteItem {
  return {
    user_id: userId,
    id: i.id,
    list_id: i.listId,
    kind: i.kind,
    title: i.title,
    body: i.body,
    body_text: i.bodyText,
    completed: i.completed,
    completed_at: i.completedAt,
    pinned: i.pinned,
    sort_order: i.sortOrder,
    remind_at: i.remindAt,
    repeat: i.repeat ?? null,
    planned_on: i.plannedOn ?? null,
    created_at: i.createdAt,
    updated_at: i.updatedAt,
    deleted_at: i.deletedAt,
    purged: i.purged,
  }
}

export function itemFromRemote(r: RemoteItem): ItemRecord {
  return {
    id: r.id,
    listId: r.list_id,
    kind: r.kind === 'note' ? 'note' : 'task',
    title: r.title ?? '',
    body: r.body ?? null,
    bodyText: r.body_text ?? '',
    completed: !!r.completed,
    completedAt: nn(r.completed_at),
    pinned: !!r.pinned,
    sortOrder: n(r.sort_order),
    remindAt: nn(r.remind_at),
    repeat: cleanRepeat(r.repeat),
    plannedOn: typeof r.planned_on === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.planned_on) ? r.planned_on : null,
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
    deletedAt: nn(r.deleted_at),
    purged: !!r.purged,
    dirty: 0,
  }
}
