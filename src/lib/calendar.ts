import type { ItemRecord } from '@/db/types'
import { nextOccurrence } from './repeat'
import { itemSteps } from './stepReminders'
import { dayKey } from './today'

/**
 * The Calendar view (src/views/CalendarView.vue): what is on each day. Weeks start on Monday.
 * Days are local; moving between them keeps the time of day (also across a clock change).
 */

export interface CalEntry {
  /** Unique in the calendar. */
  key: string
  item: ItemRecord
  /** The time (ms). For an item added to a day without a time: the start of that day. */
  at: number
  /**
   * reminder: the item's own; repeat: a later time of a repeating one (worked out, not saved);
   * step: a checklist line in the note; planned: added to that day (Today) without a time.
   */
  kind: 'reminder' | 'repeat' | 'step' | 'planned'
  /** The line's text for a step, else the item's title. */
  text: string
  done: boolean
  /** Can be moved to another day: the item's own open reminder, or a step. */
  movable: boolean
  stepId?: string
}

export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function addDays(ms: number, n: number): number {
  const d = new Date(ms)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

export function addMonths(ms: number, n: number): number {
  const d = new Date(startOfDay(ms))
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  // 31 Jan + 1 month: the last day of February.
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, last))
  return d.getTime()
}

/** Monday of the week holding `ms`. */
export function startOfWeek(ms: number): number {
  const d = new Date(startOfDay(ms))
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** The 7 days of the week holding `ms`. */
export const weekDays = (ms: number): number[] =>
  Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(ms), i))

/** The days shown for the month holding `ms`: whole weeks, Monday first. */
export function monthDays(ms: number): number[] {
  const d = new Date(ms)
  const first = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime()
  const out: number[] = []
  for (let day = startOfWeek(first); day <= last || out.length % 7; day = addDays(day, 1)) {
    out.push(day)
  }
  return out
}

/** 'YYYY-MM-DD' back to the start of that local day. */
export function fromDayKey(key: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : null
}

/** The same time of day on another day. */
export function onDay(at: number, day: number): number {
  const from = new Date(at)
  const to = new Date(day)
  to.setHours(from.getHours(), from.getMinutes(), from.getSeconds(), 0)
  return to.getTime()
}

/** Everything between `from` and `to` (ms, `to` not included), by day key, in time order. */
export function calendarEntries(
  items: ItemRecord[],
  from: number,
  to: number,
): Map<string, CalEntry[]> {
  const out = new Map<string, CalEntry[]>()
  const add = (e: CalEntry) => {
    const k = dayKey(e.at)
    const list = out.get(k)
    if (list) list.push(e)
    else out.set(k, [e])
  }
  const inRange = (at: number) => at >= from && at < to

  for (const item of items) {
    if (item.deletedAt || item.purged) continue
    const title = item.title || 'Untitled'
    const at = item.remindAt
    if (at !== null) {
      if (inRange(at)) {
        add({
          key: item.id,
          item,
          at,
          kind: 'reminder',
          text: title,
          done: item.completed,
          movable: !item.completed,
        })
      }
      // The next times of a repeating one, as far as the calendar shows.
      if (item.repeat && !item.completed) {
        let next = at
        for (let i = 0; i < 1000; i++) {
          next = nextOccurrence(item.repeat, next)
          if (next >= to) break
          if (next >= from) {
            add({
              key: `${item.id}@${next}`,
              item,
              at: next,
              kind: 'repeat',
              text: title,
              done: false,
              movable: false,
            })
          }
        }
      }
    }
    for (const step of itemSteps(item)) {
      if (!inRange(step.at)) continue
      add({
        key: `${item.id}#${step.id}`,
        item,
        at: step.at,
        kind: 'step',
        text: step.text || 'Checklist line',
        done: false,
        movable: true,
        stepId: step.id,
      })
    }
    // Added to a day without a time on that day.
    const planned = item.plannedOn ? fromDayKey(item.plannedOn) : null
    if (planned !== null && inRange(planned) && !(at !== null && dayKey(at) === item.plannedOn)) {
      add({
        key: `${item.id}~${item.plannedOn}`,
        item,
        at: planned,
        kind: 'planned',
        text: title,
        done: item.completed,
        movable: false,
      })
    }
  }
  // Untimed first, then by time; done ones after the open ones of the same time.
  const untimed = (e: CalEntry) => (e.kind === 'planned' ? 0 : 1)
  for (const list of out.values()) {
    list.sort((a, b) => untimed(a) - untimed(b) || a.at - b.at || Number(a.done) - Number(b.done))
  }
  return out
}

/** The note with one checklist line's reminder moved (a copy). */
export function moveStep(body: unknown, stepId: string, at: number): unknown {
  const copy = structuredClone(body) as {
    type?: string
    attrs?: Record<string, unknown>
    content?: unknown[]
  }
  const walk = (n: typeof copy): boolean => {
    if (n.type === 'taskItem' && n.attrs?.rid === stepId) {
      n.attrs.remindAt = at
      return true
    }
    return (n.content ?? []).some((c) => walk(c as typeof copy))
  }
  walk(copy)
  return copy
}
