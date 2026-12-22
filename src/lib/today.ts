import type { ItemRecord } from '@/db/types'
import { firstReminderAt } from '@/lib/stepReminders'

/**
 * The Today view: what is due today (or late), plus what was added to Today by hand.
 * "Today" is the device's local day. Pure logic, so it can be tested.
 */

/** 'YYYY-MM-DD' in local time. */
export function dayKey(ms: number = Date.now()): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function endOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

const live = (i: ItemRecord) => !i.deletedAt && !i.purged

/** Belongs in Today: due by the end of today, or added to Today (today). */
export function inToday(i: ItemRecord, now: number): boolean {
  if (!live(i)) return false
  if (i.plannedOn === dayKey(now)) return true
  const at = firstReminderAt(i)
  return at !== null && at <= endOfDay(now)
}

/**
 * Open items in Today: late and timed ones first (by time), then the ones added by hand
 * (in list order). Ticked-off ones are those done today.
 */
export function todayItems(items: ItemRecord[], now: number) {
  const open = items
    .filter((i) => !i.completed && inToday(i, now))
    .sort((a, b) => {
      const at = (i: ItemRecord) => {
        const t = firstReminderAt(i)
        return t !== null && t <= endOfDay(now) ? t : Infinity
      }
      const ta = at(a)
      const tb = at(b)
      return ta - tb || a.sortOrder - b.sortOrder
    })
  const start = startOfDay(now)
  const completed = items
    .filter((i) => i.completed && live(i) && (i.completedAt ?? 0) >= start && inToday(i, now))
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
  return { open, completed }
}

/**
 * "Plan your day": open tasks worth adding to Today. Left over from an earlier day first, then
 * pinned, then due tomorrow, then the newest. At most `max`.
 */
export function todaySuggestions(items: ItemRecord[], now: number, max = 6): ItemRecord[] {
  const today = dayKey(now)
  const tomorrowEnd = endOfDay(endOfDay(now) + 1)
  const rank = (i: ItemRecord) => {
    if (i.plannedOn && i.plannedOn < today) return 0
    if (i.pinned) return 1
    if (i.remindAt !== null && i.remindAt <= tomorrowEnd) return 2
    return 3
  }
  return items
    .filter((i) => live(i) && i.kind === 'task' && !i.completed && !inToday(i, now))
    .sort((a, b) => rank(a) - rank(b) || b.createdAt - a.createdAt)
    .slice(0, max)
}

/** Why an item is suggested, shown under it. */
export function suggestionReason(i: ItemRecord, now: number): string | null {
  if (i.plannedOn && i.plannedOn < dayKey(now)) return 'Not done on an earlier day'
  if (i.pinned) return 'Pinned'
  if (i.remindAt !== null) return 'Due soon'
  return null
}
