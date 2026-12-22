import { beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { db, NotesDB } from '@/db/db'
import * as repo from '@/db/repo'
import { exportAll, importBackup } from '@/db/backup'
import type { ItemRecord } from '@/db/types'
import { parseCapture } from '@/lib/parseCapture'
import { findWhen, formatWhen, reminderPresets } from '@/lib/when'
import { dueReminders, MISSED_LIMIT, nextReminderAt, pruneFired } from '@/lib/reminders'
import { itemFromRemote, itemToRemote } from '@/sync/mapping'

// Wednesday 18 Dec 2024, 10:30 local time.
const NOW = new Date(2024, 11, 18, 10, 30)
const local = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime()
const when = (s: string) => findWhen(s, NOW)?.at ?? null

beforeEach(async () => {
  await db.lists.clear()
  await db.items.clear()
  await db.meta.clear()
})

describe('@time', () => {
  it('reads days', () => {
    expect(when('@today')).toBe(local(2024, 12, 18, 11)) // 9:00 has passed -> next full hour
    expect(when('@tonight')).toBe(local(2024, 12, 18, 20))
    expect(when('@tomorrow')).toBe(local(2024, 12, 19, 9))
    expect(when('@tmr')).toBe(local(2024, 12, 19, 9))
  })

  it('reads times', () => {
    expect(when('@9am')).toBe(local(2024, 12, 19, 9)) // passed today -> tomorrow
    expect(when('@3pm')).toBe(local(2024, 12, 18, 15))
    expect(when('@18:00')).toBe(local(2024, 12, 18, 18))
    expect(when('@18h30')).toBe(local(2024, 12, 18, 18, 30))
    expect(when('@12am')).toBe(local(2024, 12, 19, 0))
    expect(when('@noon')).toBe(local(2024, 12, 18, 12))
  })

  it('reads a day and a time together, in either order', () => {
    expect(when('@tomorrow 8am')).toBe(local(2024, 12, 19, 8))
    expect(when('@tomorrow at 8:15')).toBe(local(2024, 12, 19, 8, 15))
    expect(when('@tomorrow 8 am')).toBe(local(2024, 12, 19, 8))
    expect(when('@8pm tomorrow')).toBe(local(2024, 12, 19, 20))
  })

  it('reads weekdays as the next one', () => {
    expect(when('@thu')).toBe(local(2024, 12, 19, 9))
    expect(when('@fri 14:00')).toBe(local(2024, 12, 20, 14))
    expect(when('@monday')).toBe(local(2024, 12, 23, 9))
    // Today is Wednesday: later today is today, an earlier time is next week.
    expect(when('@wed 5pm')).toBe(local(2024, 12, 18, 17))
    expect(when('@wed 9am')).toBe(local(2024, 12, 25, 9))
  })

  it('reads dates (day/month)', () => {
    expect(when('@20/12 9am')).toBe(local(2024, 12, 20, 9))
    expect(when('@25.12')).toBe(local(2024, 12, 25, 9))
    expect(when('@1/3/2025 18:00')).toBe(local(2025, 3, 1, 18))
    expect(when('@10/12')).toBe(local(2025, 12, 10, 9)) // already passed -> next year
  })

  it('reads "in …"', () => {
    expect(when('@in 2h')).toBe(NOW.getTime() + 2 * 3600_000)
    expect(when('@in 30 min')).toBe(NOW.getTime() + 30 * 60_000)
    expect(when('@in 3 days')).toBe(NOW.getTime() + 3 * 86400_000)
  })

  it('ignores @ that is not a time', () => {
    expect(when('email me@example.com')).toBeNull()
    expect(when('ask @john')).toBeNull()
    expect(when('@32/12')).toBeNull()
    expect(when('@25:00')).toBeNull()
    expect(when('@')).toBeNull()
  })

  it('takes the first @ that reads as a time', () => {
    expect(when('ask @john @fri')).toBe(local(2024, 12, 20, 9))
  })

  it('formats reminder times', () => {
    const now = NOW.getTime()
    expect(formatWhen(local(2024, 12, 18, 15), now, 'en-GB')).toBe('Today 15:00')
    expect(formatWhen(local(2024, 12, 19, 9), now, 'en-GB')).toBe('Tomorrow 9:00')
    expect(formatWhen(local(2024, 12, 20, 9), now, 'en-GB')).toBe('Fri 9:00')
    expect(formatWhen(local(2024, 12, 30, 9), now, 'en-GB')).toBe('30 Dec 9:00')
    expect(formatWhen(local(2025, 1, 30, 9), now, 'en-GB')).toBe('30 Jan 2025 9:00')
  })

  it('offers sensible presets', () => {
    const labels = reminderPresets(NOW).map((p) => p.label)
    expect(labels).toEqual(['Later today', 'This evening', 'Tomorrow', 'Next week'])
    const nextWeek = reminderPresets(NOW).find((p) => p.label === 'Next week')!
    expect(nextWeek.at).toBe(local(2024, 12, 23, 9)) // next Monday
  })
})

describe('capture: task or note, with a reminder', () => {
  it('removes the @time from the title and keeps the rest', () => {
    const p = parseCapture('Buy coffee @tomorrow 8am #shopping !', NOW)
    expect(p).toMatchObject({
      title: 'Buy coffee',
      listTag: 'shopping',
      pinned: true,
      remindAt: local(2024, 12, 19, 8),
      kind: null,
    })
    expect(parseCapture('Call mum @fri!', NOW)).toMatchObject({ title: 'Call mum', pinned: true })
  })

  it('"- " at the start makes a task, " // " makes a note', () => {
    expect(parseCapture('- Pay rent', NOW)).toMatchObject({ title: 'Pay rent', kind: 'task' })
    expect(parseCapture('Idea // more text', NOW)).toMatchObject({ kind: 'note' })
    expect(parseCapture('- Call bank // ask about fees', NOW)).toMatchObject({
      title: 'Call bank',
      kind: 'task',
      bodyText: 'ask about fees',
    })
    expect(parseCapture('Plain', NOW).kind).toBeNull()
    expect(parseCapture('a - b', NOW).title).toBe('a - b')
  })

  it('does not read @ inside the note body', () => {
    const p = parseCapture('Meeting // at @fri maybe', NOW)
    expect(p.remindAt).toBeNull()
    expect(p.bodyText).toBe('at @fri maybe')
  })

  it('saves the kind and the reminder', async () => {
    const note = await repo.captureItem('Gift ideas', undefined, 'note')
    expect(note?.item).toMatchObject({ kind: 'note' })
    const task = await repo.captureItem('- Gift for mum @in 2h', undefined, 'note')
    expect(task?.item.kind).toBe('task')
    expect(task?.item.remindAt).toBeGreaterThan(Date.now())
    expect(task?.item.title).toBe('Gift for mum')
    const def = await repo.captureItem('Plain')
    expect(def?.item.kind).toBe('task')
    // The chip beats the text and the switch.
    const chip = await repo.captureItem('- Chosen with the chip', undefined, 'task', 'note')
    expect(chip?.item.kind).toBe('note')
  })

  it('notes cannot be ticked off; changing a done task to a note un-ticks it', async () => {
    const r = await repo.captureItem('Thoughts', undefined, 'note')
    await repo.toggleComplete(r!.item.id)
    expect((await db.items.get(r!.item.id))?.completed).toBe(false)

    const t = await repo.captureItem('Task')
    await repo.toggleComplete(t!.item.id)
    await repo.setKind(t!.item.id, 'note')
    const changed = await db.items.get(t!.item.id)
    expect(changed).toMatchObject({ kind: 'note', completed: false, completedAt: null, dirty: 1 })
  })

  it('sets and removes reminders', async () => {
    const r = await repo.captureItem('Dentist')
    await repo.setReminder(r!.item.id, 123)
    expect((await db.items.get(r!.item.id))?.remindAt).toBe(123)
    await repo.setReminder(r!.item.id, null)
    expect((await db.items.get(r!.item.id))?.remindAt).toBeNull()
  })
})

describe('reminder alerts', () => {
  const item = (p: Partial<ItemRecord>): ItemRecord => ({
    id: 'x',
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
  const now = 1_000_000_000_000

  it('alerts once for due reminders, never for future, done or deleted ones', () => {
    const items = [
      item({ id: 'due', remindAt: now - 1000 }),
      item({ id: 'note', kind: 'note', remindAt: now - 500 }),
      item({ id: 'future', remindAt: now + 1000 }),
      item({ id: 'done', remindAt: now - 1000, completed: true }),
      item({ id: 'trash', remindAt: now - 1000, deletedAt: now }),
      item({ id: 'none' }),
    ]
    const { alert } = dueReminders(items, {}, now)
    expect(alert.map((r) => r.key)).toEqual(['due', 'note'])
    expect(dueReminders(items, { due: now - 1000, note: now - 500 }, now).alert).toEqual([])
  })

  it('alerts again when the time changes', () => {
    const items = [item({ id: 'a', remindAt: now - 10 })]
    expect(dueReminders(items, { a: now - 99999 }, now).alert).toHaveLength(1)
  })

  it('does not alert for reminders missed long ago', () => {
    const items = [item({ id: 'old', remindAt: now - MISSED_LIMIT - 1 })]
    const { alert, skip } = dueReminders(items, {}, now)
    expect(alert).toEqual([])
    expect(skip.map((r) => r.key)).toEqual(['old'])
  })

  it('forgets reminders that changed or were deleted', () => {
    const items = [item({ id: 'a', remindAt: 5 }), item({ id: 'b', remindAt: 7 })]
    expect(pruneFired({ a: 5, b: 6, gone: 1 }, items)).toEqual({ a: 5 })
  })

  it('finds the next reminder', () => {
    const items = [
      item({ id: 'a', remindAt: now + 50 }),
      item({ id: 'b', remindAt: now + 10 }),
      item({ id: 'c', remindAt: now + 5, completed: true }),
    ]
    expect(nextReminderAt(items, now)).toBe(now + 10)
    expect(nextReminderAt([], now)).toBeNull()
  })
})

describe('storage and sync of the kind', () => {
  it('maps kind to and from Supabase; old rows without it are tasks', async () => {
    const r = await repo.captureItem('Idea', undefined, 'note')
    const remote = itemToRemote(r!.item, 'u1')
    expect(remote.kind).toBe('note')
    expect(itemFromRemote(remote).kind).toBe('note')
    const { kind: _k, ...old } = remote
    expect(itemFromRemote(old).kind).toBe('task')
  })

  it('keeps the kind in backups; old backups import as tasks', async () => {
    await repo.captureItem('Idea', undefined, 'note')
    const file = await exportAll()
    expect(file.items[0]?.kind).toBe('note')
    await db.items.clear()
    const { kind: _k, ...oldItem } = file.items[0]!
    await importBackup(JSON.stringify({ ...file, items: [oldItem] }))
    expect((await db.items.toArray())[0]?.kind).toBe('task')
  })

  it('upgrades a version-1 database: existing items become tasks, not re-uploaded', async () => {
    const name = 'upgrade-test'
    await Dexie.delete(name)
    const v1 = new Dexie(name)
    v1.version(1).stores({
      lists: 'id, dirty, updatedAt',
      items: 'id, listId, dirty, updatedAt, deletedAt',
      meta: 'key',
    })
    await v1.table('items').add({ id: 'old', listId: 'inbox', title: 'Old', dirty: 0 })
    v1.close()

    const v2 = new NotesDB(name)
    const upgraded = await v2.items.get('old')
    expect(upgraded).toMatchObject({ kind: 'task', dirty: 0 })
    v2.close()
    await Dexie.delete(name)
  })
})
