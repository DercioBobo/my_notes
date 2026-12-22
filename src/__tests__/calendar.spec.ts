import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  calendarEntries,
  monthDays,
  moveStep,
  onDay,
  startOfWeek,
  weekDays,
} from '@/lib/calendar'
import { dayKey } from '@/lib/today'
import { stepReminders } from '@/lib/stepReminders'
import type { ItemRecord } from '@/db/types'

const at = (y: number, m: number, d: number, h = 0, mi = 0) =>
  new Date(y, m - 1, d, h, mi).getTime()
const item = (p: Partial<ItemRecord>): ItemRecord => ({
  id: 'x',
  listId: 'inbox',
  kind: 'task',
  title: 'T',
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

describe('calendar days', () => {
  it('weeks start on Monday; a month is whole weeks', () => {
    expect(dayKey(startOfWeek(at(2026, 12, 27)))).toBe('2026-12-21') // a Sunday
    expect(weekDays(at(2026, 12, 23)).map((d) => dayKey(d))).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ])
    const dec = monthDays(at(2026, 12, 15))
    expect(dayKey(dec[0]!)).toBe('2026-11-30')
    expect(dayKey(dec.at(-1)!)).toBe('2027-01-03')
    expect(dec.length % 7).toBe(0)
    // February 2027 starts on a Monday and ends on a Sunday: exactly 4 weeks.
    expect(monthDays(at(2027, 2, 10))).toHaveLength(28)
  })

  it('steps through months and keeps the time across a clock change', () => {
    expect(dayKey(addMonths(at(2027, 1, 31), 1))).toBe('2027-02-28')
    expect(dayKey(addMonths(at(2026, 12, 22), 1))).toBe('2027-01-22')
    // Days are whole local days, also over the March clock change.
    expect(dayKey(addDays(at(2027, 3, 27), 2))).toBe('2027-03-29')
    expect(new Date(onDay(at(2027, 3, 26, 9, 30), at(2027, 3, 29))).getHours()).toBe(9)
    expect(new Date(onDay(at(2027, 3, 26, 9, 30), at(2027, 3, 29))).getMinutes()).toBe(30)
  })
})

describe('what is on each day', () => {
  const from = at(2026, 12, 21)
  const to = at(2026, 12, 28)

  it('reminders, done ones faded, not deleted ones', () => {
    const m = calendarEntries(
      [
        item({ id: 'a', title: 'Dentist', remindAt: at(2026, 12, 23, 15) }),
        item({ id: 'b', title: 'Early', remindAt: at(2026, 12, 23, 8) }),
        item({ id: 'c', title: 'Done', remindAt: at(2026, 12, 23, 8), completed: true }),
        item({ id: 'd', title: 'Gone', remindAt: at(2026, 12, 23, 9), deletedAt: 1 }),
        item({ id: 'e', title: 'Next month', remindAt: at(2027, 1, 5, 9) }),
      ],
      from,
      to,
    )
    expect([...m.keys()]).toEqual(['2026-12-23'])
    expect(m.get('2026-12-23')!.map((e) => [e.text, e.done, e.movable])).toEqual([
      ['Early', false, true],
      ['Done', true, false],
      ['Dentist', false, true],
    ])
  })

  it('the later times of a repeating one, not movable', () => {
    const rule = {
      every: 'day' as const,
      time: '09:00',
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }
    const m = calendarEntries(
      [item({ id: 'v', title: 'Vitamins', remindAt: at(2026, 12, 25, 9), repeat: rule })],
      from,
      to,
    )
    expect([...m.keys()]).toEqual(['2026-12-25', '2026-12-26', '2026-12-27'])
    expect(m.get('2026-12-25')![0]).toMatchObject({ kind: 'reminder', movable: true })
    expect(m.get('2026-12-26')![0]).toMatchObject({ kind: 'repeat', movable: false })
    expect(new Date(m.get('2026-12-27')![0]!.at).getHours()).toBe(9)
    // Ticked off: only the one it had.
    const done = calendarEntries(
      [item({ remindAt: at(2026, 12, 25, 9), repeat: rule, completed: true })],
      from,
      to,
    )
    expect([...done.keys()]).toEqual(['2026-12-25'])
  })

  it('checklist lines with a reminder, and items added to a day', () => {
    const body = {
      type: 'doc',
      content: [
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false, remindAt: at(2026, 12, 24, 10), rid: 'r1' },
              content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Book flights' }] }],
            },
          ],
        },
      ],
    }
    const m = calendarEntries(
      [
        item({ id: 'trip', kind: 'note', title: 'Trip', body }),
        item({ id: 'p', title: 'Planned', plannedOn: '2026-12-22' }),
        item({
          id: 'q',
          title: 'Planned and timed',
          plannedOn: '2026-12-22',
          remindAt: at(2026, 12, 22, 7),
        }),
      ],
      from,
      to,
    )
    expect(m.get('2026-12-24')![0]).toMatchObject({
      kind: 'step',
      text: 'Book flights',
      stepId: 'r1',
      movable: true,
    })
    // Untimed first; a timed one is not shown twice.
    expect(m.get('2026-12-22')!.map((e) => [e.text, e.kind])).toEqual([
      ['Planned', 'planned'],
      ['Planned and timed', 'reminder'],
    ])

    const moved = moveStep(body, 'r1', at(2026, 12, 27, 10))
    expect(stepReminders(moved)[0]!.at).toBe(at(2026, 12, 27, 10))
    expect(stepReminders(body)[0]!.at).toBe(at(2026, 12, 24, 10)) // a copy
  })
})
