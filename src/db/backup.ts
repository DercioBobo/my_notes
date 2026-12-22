import { db } from './db'
import { mergeRecords } from './merge'
import { cleanRepeat } from '@/lib/repeat'
import { LIST_COLORS, type ItemRecord, type ListColor, type ListRecord } from './types'

export interface BackupFile {
  app: 'my-notes'
  version: 1
  exportedAt: string
  lists: Omit<ListRecord, 'dirty'>[]
  items: Omit<ItemRecord, 'dirty'>[]
}

/** Everything, including Trash. Tombstones of deleted lists / purged items are left out. */
export async function exportAll(): Promise<BackupFile> {
  const lists = (await db.lists.toArray()).filter((l) => !l.deletedAt)
  const items = (await db.items.toArray()).filter((i) => !i.purged)
  const strip = <T extends { dirty: 0 | 1 }>({ dirty: _dirty, ...rest }: T) => rest
  return {
    app: 'my-notes',
    version: 1,
    exportedAt: new Date().toISOString(),
    lists: lists.map(strip),
    items: items.map(strip),
  }
}

export function backupFileName(date = new Date()): string {
  return `my-notes-backup-${date.toISOString().slice(0, 10)}.json`
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const num = (v: unknown, fallback: number | null = null) =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback)

function toList(raw: unknown): ListRecord | null {
  if (!isObj(raw) || typeof raw.id !== 'string') return null
  const now = Date.now()
  const color = LIST_COLORS.includes(raw.color as ListColor) ? (raw.color as ListColor) : 'blue'
  return {
    id: raw.id,
    name: str(raw.name, 'List') || 'List',
    color,
    sortOrder: num(raw.sortOrder, now) as number,
    createdAt: num(raw.createdAt, now) as number,
    updatedAt: num(raw.updatedAt, now) as number,
    deletedAt: num(raw.deletedAt),
    dirty: 1,
  }
}

function toItem(raw: unknown): ItemRecord | null {
  if (!isObj(raw) || typeof raw.id !== 'string') return null
  const now = Date.now()
  return {
    id: raw.id,
    listId: str(raw.listId, 'inbox') || 'inbox',
    kind: raw.kind === 'note' ? 'note' : 'task',
    title: str(raw.title),
    body: isObj(raw.body) ? (raw.body as ItemRecord['body']) : null,
    bodyText: str(raw.bodyText),
    completed: raw.completed === true && raw.kind !== 'note',
    completedAt: num(raw.completedAt),
    pinned: raw.pinned === true,
    sortOrder: num(raw.sortOrder, -now) as number,
    remindAt: num(raw.remindAt),
    repeat: cleanRepeat(raw.repeat),
    plannedOn: typeof raw.plannedOn === 'string' ? raw.plannedOn : null,
    createdAt: num(raw.createdAt, now) as number,
    updatedAt: num(raw.updatedAt, now) as number,
    deletedAt: num(raw.deletedAt),
    purged: raw.purged === true,
    dirty: 1,
  }
}

/**
 * Imports a backup. Records are merged by id: an imported copy only replaces a local one
 * when it is newer, so importing the same file twice is safe.
 */
export async function importBackup(json: string): Promise<{ lists: number; items: number }> {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!isObj(data) || data.app !== 'my-notes' || !Array.isArray(data.items)) {
    throw new Error('This is not a My Notes backup file.')
  }
  const lists = (Array.isArray(data.lists) ? data.lists : [])
    .map(toList)
    .filter((l): l is ListRecord => !!l)
  const items = data.items.map(toItem).filter((i): i is ItemRecord => !!i)
  return mergeRecords(lists, items, 1)
}
