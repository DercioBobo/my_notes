import { beforeEach, describe, expect, it } from 'vitest'
import { cleanRepeat, formatRepeat, nextOccurrence, ruleFor, type Repeat } from '@/lib/repeat'
import { parseCapture } from '@/lib/parseCapture'
import { dayKey, inToday, todayItems, todaySuggestions } from '@/lib/today'
import { noteFromShared } from '@/lib/sharedContent'
import { tidySpoken } from '@/lib/voice'
import { checklistProgress, justFinished } from '@/lib/checklist'
import { db } from '@/db/db'
import * as repo from '@/db/repo'
import { itemFromRemote, itemToRemote } from '@/sync/mapping'
import type { ItemRecord } from '@/db/types'

const utc = (s: string) => Date.parse(s)

describe('repeat rules', () => {
  const lisbon = (every: Repeat['every'], extra: Partial<Repeat> = {}): Repeat => ({
    every,
    time: '09:00',
    tz: 'Europe/Lisbon',
    ...extra,
  })

  it('every day: the next 09:00 in the rule’s own time zone', () => {
    // 08:00 UTC = 08:00 Lisbon in winter.
    expect(nextOccurrence(lisbon('day'), utc('2026-12-22T08:00:00Z'))).toBe(
      utc('2026-12-22T09:00:00Z'),
    )
    expect(nextOccurrence(lisbon('day'), utc('2026-12-22T09:00:00Z'))).toBe(
      utc('2026-12-23T09:00:00Z'),
    )
  })

  it('keeps 09:00 local across a daylight saving change', () => {
    // Lisbon moves to summer time on 29 March 2026: 09:00 local is then 08:00 UTC.
    expect(nextOccurrence(lisbon('day'), utc('2026-03-28T12:00:00Z'))).toBe(
      utc('2026-03-29T08:00:00Z'),
    )
  })

  it('weekdays skip the weekend', () => {
    // Friday 25 Dec 2026, after 09:00 -> Monday 28th.
    expect(nextOccurrence(lisbon('weekday'), utc('2026-12-25T10:00:00Z'))).toBe(
      utc('2026-12-28T09:00:00Z'),
    )
  })

  it('every week on the chosen days', () => {
    const rule = lisbon('week', { days: [0, 3] }) // Sun, Wed
    expect(nextOccurrence(rule, utc('2026-12-22T10:00:00Z'))).toBe(utc('2026-12-23T09:00:00Z'))
    expect(nextOccurrence(rule, utc('2026-12-23T10:00:00Z'))).toBe(utc('2026-12-27T09:00:00Z'))
  })

  it('every month on the 31st falls on the last day of shorter months', () => {
    const rule = lisbon('month', { date: 31 })
    expect(nextOccurrence(rule, utc('2027-01-31T10:00:00Z'))).toBe(utc('2027-02-28T09:00:00Z'))
  })

  it('every year', () => {
    const rule = lisbon('year', { date: 29, month: 2 })
    expect(nextOccurrence(rule, utc('2027-01-01T00:00:00Z'))).toBe(utc('2027-02-28T09:00:00Z'))
    expect(nextOccurrence(rule, utc('2027-03-01T00:00:00Z'))).toBe(utc('2028-02-29T09:00:00Z'))
  })

  it('works in other time zones (the server uses the rule’s zone, not its own)', () => {
    const tokyo: Repeat = { every: 'day', time: '07:30', tz: 'Asia/Tokyo' }
    expect(nextOccurrence(tokyo, utc('2026-12-22T00:00:00Z'))).toBe(utc('2026-12-22T22:30:00Z'))
  })

  it('makes a rule from a date, and describes it', () => {
    const at = utc('2026-12-27T09:00:00Z') // a Sunday
    expect(ruleFor('week', at, 'Europe/Lisbon')).toEqual({
      every: 'week',
      time: '09:00',
      tz: 'Europe/Lisbon',
      days: [0],
    })
    expect(formatRepeat(ruleFor('week', at, 'Europe/Lisbon'))).toBe('Every Sun')
    expect(formatRepeat(ruleFor('month', at, 'Europe/Lisbon'))).toBe('Every month on the 27th')
    expect(formatRepeat(lisbon('month', { date: 1 }))).toBe('Every month on the 1st')
    expect(formatRepeat(lisbon('month', { date: 22 }))).toBe('Every month on the 22nd')
    expect(formatRepeat(lisbon('month', { date: 13 }))).toBe('Every month on the 13th')
    expect(formatRepeat(ruleFor('year', at, 'Europe/Lisbon'))).toBe('Every year on 27 Dec')
  })

  it('rejects broken rules from the server', () => {
    expect(cleanRepeat(null)).toBeNull()
    expect(cleanRepeat({ every: 'hourly', time: '09:00' })).toBeNull()
    expect(cleanRepeat({ every: 'day', time: 'soon' })).toBeNull()
    expect(cleanRepeat({ every: 'day', time: '09:00' })).toEqual({
      every: 'day',
      time: '09:00',
      tz: 'UTC',
    })
  })
})

// Tuesday 22 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 22, 10, 0)
const local = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).getTime()

describe('repeats in the capture bar', () => {
  const plain = (s: string) => parseCapture(s, NOW, { plainTimes: true })

  it.each([
    ['Water plants every sunday', 'Water plants', local(12, 27, 9), 'Every Sun'],
    ['Standup every weekday 9:30', 'Standup', local(12, 23, 9, 30), 'Every weekday'],
    ['Vitamins every day 8am', 'Vitamins', local(12, 23, 8), 'Every day'],
    ['Pay rent monthly', 'Pay rent', new Date(2027, 0, 22, 9).getTime(), 'Every month on the 22nd'],
    ['Review the week every fri at 17:00', 'Review the week', local(12, 25, 17), 'Every Fri'],
  ])('%s', (input, title, at, label) => {
    const p = plain(input)
    expect(p.title).toBe(title)
    expect(p.remindAt).toBe(at)
    expect(p.repeat && formatRepeat(p.repeat)).toBe(label)
  })

  it('works with @, also when plain times are off', () => {
    const p = parseCapture('Gym @every mon 7am', NOW)
    expect(p.title).toBe('Gym')
    expect(p.remindAt).toBe(local(12, 28, 7))
    expect(p.repeat?.days).toEqual([1])
  })

  it('a repeat word at the start is part of the title', () => {
    for (const t of ['Monthly report', 'Weekly review', 'Daily standup notes']) {
      const p = plain(t)
      expect(p.remindAt).toBeNull()
      expect(p.title).toBe(t)
    }
  })
})

const item = (p: Partial<ItemRecord>): ItemRecord => ({
  id: Math.random().toString(36).slice(2),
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

describe('Today', () => {
  const now = NOW.getTime()

  it('has what is due today or late, and what was added to Today', () => {
    const late = item({ title: 'late', remindAt: local(12, 20, 9) })
    const later = item({ title: 'later', remindAt: local(12, 22, 18) })
    const added = item({ title: 'added', plannedOn: dayKey(now) })
    const tomorrow = item({ title: 'tomorrow', remindAt: local(12, 23, 9) })
    const yesterdayPlan = item({ title: 'old plan', plannedOn: '2026-12-21' })
    const binned = item({ title: 'binned', remindAt: local(12, 22, 11), deletedAt: 1 })
    const { open } = todayItems([added, tomorrow, later, late, yesterdayPlan, binned], now)
    expect(open.map((i) => i.title)).toEqual(['late', 'later', 'added'])
    expect(inToday(tomorrow, now)).toBe(false)
  })

  it('shows what was done today in its Completed section', () => {
    const done = item({
      title: 'done',
      plannedOn: dayKey(now),
      completed: true,
      completedAt: now - 1000,
    })
    const doneYesterday = item({
      title: 'old',
      remindAt: local(12, 21, 9),
      completed: true,
      completedAt: local(12, 21, 10),
    })
    expect(todayItems([done, doneYesterday], now).completed.map((i) => i.title)).toEqual(['done'])
  })

  it('suggests left-over, pinned and soon-due tasks first', () => {
    const fresh = item({ title: 'fresh', createdAt: now })
    const pinned = item({ title: 'pinned', pinned: true })
    const leftover = item({ title: 'leftover', plannedOn: '2026-12-21' })
    const soon = item({ title: 'soon', remindAt: local(12, 23, 9) })
    const note = item({ title: 'note', kind: 'note', pinned: true })
    const inToday = item({ title: 'already', plannedOn: dayKey(now) })
    expect(
      todaySuggestions([fresh, pinned, leftover, soon, note, inToday], now).map((i) => i.title),
    ).toEqual(['leftover', 'pinned', 'soon', 'fresh'])
  })
})

describe('repeating tasks and Today in the database', () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.lists.clear()
  })

  it('ticking off a repeating task moves it to its next date', async () => {
    const r = await repo.captureItem('Water plants every sunday', undefined, 'task', null, {
      plainTimes: true,
    })
    const first = r!.item.remindAt!
    await repo.setPlannedToday(r!.item.id, true)
    await repo.toggleComplete(r!.item.id)
    const after = (await db.items.get(r!.item.id))!
    expect(after.completed).toBe(false)
    expect(after.remindAt! - first).toBeGreaterThanOrEqual(6 * 86400_000)
    expect(after.plannedOn).toBeNull()
  })

  it('removing the reminder stops the repeat; a snooze keeps it', async () => {
    const r = await repo.captureItem('Gym @every mon 7am')
    await repo.setReminder(r!.item.id, Date.now() + 600_000)
    expect((await db.items.get(r!.item.id))!.repeat?.every).toBe('week')
    await repo.setReminder(r!.item.id, null)
    expect((await db.items.get(r!.item.id))!.repeat).toBeNull()
  })

  it('captured in Today: added to Today', async () => {
    const r = await repo.captureItem('Buy bread', undefined, 'task', null, {}, true)
    expect(r!.item.plannedOn).toBe(dayKey())
  })

  it('syncs the repeat and Today', () => {
    const it = item({
      repeat: { every: 'day', time: '09:00', tz: 'UTC' },
      plannedOn: '2026-12-22',
      remindAt: 5,
    })
    const back = itemFromRemote(itemToRemote(it, 'u'))
    expect(back.repeat).toEqual(it.repeat)
    expect(back.plannedOn).toBe('2026-12-22')
    // Rows from before this version have neither.
    const old = itemToRemote(item({}), 'u')
    delete old.repeat
    delete old.planned_on
    expect(itemFromRemote(old)).toMatchObject({ repeat: null, plannedOn: null })
  })
})

describe('Share → My Notes', () => {
  it('a web page: title, and the link in the note', () => {
    const n = noteFromShared({ title: 'Great recipe', text: '', url: 'https://food.example/pie' })
    expect(n.title).toBe('Great recipe')
    expect(n.bodyText).toBe('https://food.example/pie')
    expect(n.body?.content?.[0]?.content?.[0]?.marks?.[0]).toEqual({
      type: 'link',
      attrs: { href: 'https://food.example/pie' },
    })
  })

  it('text with a link inside, and no title', () => {
    const n = noteFromShared({ title: '', text: 'Look at this\nhttps://x.example/a', url: '' })
    expect(n.title).toBe('Look at this')
    expect(n.bodyText).toBe('https://x.example/a')
  })

  it('only a link: named after the site', () => {
    expect(
      noteFromShared({ title: '', text: 'https://www.youtube.com/watch?v=1', url: '' }).title,
    ).toBe('youtube.com')
  })

  it('only pictures', () => {
    const n = noteFromShared({ title: '', text: '', url: '' }, ['data:image/webp;base64,AA'])
    expect(n.title).toBe('Picture')
    expect(n.body?.content).toEqual([
      { type: 'image', attrs: { src: 'data:image/webp;base64,AA' } },
    ])
  })
})

describe('speaking into the capture bar', () => {
  it.each([
    ['remind me to call mom tomorrow at 9 a.m.', 'Remind me to call mom tomorrow at 9am'],
    ['dentist friday at 3:30 p.m', 'Dentist friday at 3:30pm'],
    ['standup at nine o’clock'.replace('’', "'"), 'Standup at 9:00'],
    ['call mom tomorrow at 9', 'Call mom tomorrow at 9:00'],
    ['water plants every sunday at 8 AM.', 'Water plants every sunday at 8am'],
  ])('%s', (spoken, typed) => {
    expect(tidySpoken(spoken)).toBe(typed)
  })

  it('then reads as a reminder', () => {
    const p = parseCapture(tidySpoken('remind me to call mom tomorrow at 9'), NOW, {
      plainTimes: true,
    })
    expect(p.title).toBe('call mom')
    expect(p.remindAt).toBe(local(12, 23, 9))
  })
})

describe('subtasks', () => {
  const box = (checked: boolean, text: string, nested?: object[]) => ({
    type: 'taskItem',
    attrs: { checked },
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }, ...(nested ?? [])],
  })

  it('counts the boxes in the note, nested ones too', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Packing' }] },
        {
          type: 'taskList',
          content: [
            box(true, 'Passport'),
            box(false, 'Clothes', [{ type: 'taskList', content: [box(true, 'Socks')] }]),
          ],
        },
      ],
    }
    expect(checklistProgress(doc)).toEqual({ done: 2, total: 3 })
    expect(checklistProgress({ type: 'doc', content: [{ type: 'paragraph' }] })).toBeNull()
    expect(checklistProgress(null)).toBeNull()
  })

  it('knows when the last box was just ticked', () => {
    expect(justFinished({ done: 1, total: 2 }, { done: 2, total: 2 })).toBe(true)
    expect(justFinished({ done: 2, total: 2 }, { done: 2, total: 2 })).toBe(false)
    expect(justFinished(null, { done: 1, total: 1 })).toBe(false) // a box added already ticked
  })
})
