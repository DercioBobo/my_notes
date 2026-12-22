import type { ItemRecord } from '@/db/types'
import { reminderKey, stepReminders, type StepReminder } from '@/lib/stepReminders'

/**
 * Which reminders should alert now. Pure logic, so it can be tested.
 *
 * A reminder is an item's own, or one on a checklist line in its note (a step). Each device
 * remembers which reminders it has already shown (key -> reminder time), so a reminder alerts
 * once per device. Changing the time makes it alert again.
 * Reminders that were missed by more than MISSED_LIMIT (the app was closed) don't alert;
 * they are shown in red in the list instead.
 */

export const MISSED_LIMIT = 12 * 60 * 60 * 1000

export type FiredMap = Record<string, number>

export interface Reminder {
  /** The item id, or "item#line" for a step (see reminderKey). */
  key: string
  item: ItemRecord
  at: number
  /** The checklist line, for a step's reminder. */
  step: StepReminder | null
}

/** Every reminder of the open items. */
export function allReminders(items: ItemRecord[]): Reminder[] {
  const out: Reminder[] = []
  for (const item of items) {
    if (item.deletedAt || item.purged || item.completed) continue
    if (item.remindAt !== null) out.push({ key: item.id, item, at: item.remindAt, step: null })
    for (const step of stepReminders(item.body)) {
      out.push({ key: reminderKey(item.id, step.id), item, at: step.at, step })
    }
  }
  return out
}

export function dueReminders(
  items: ItemRecord[],
  fired: FiredMap,
  now: number,
): { alert: Reminder[]; skip: Reminder[] } {
  const alert: Reminder[] = []
  const skip: Reminder[] = []
  for (const r of allReminders(items)) {
    if (r.at > now || fired[r.key] === r.at) continue
    if (now - r.at > MISSED_LIMIT) skip.push(r)
    else alert.push(r)
  }
  alert.sort((a, b) => a.at - b.at)
  return { alert, skip }
}

/** Removes entries for reminders that no longer exist or whose time changed. */
export function pruneFired(fired: FiredMap, items: ItemRecord[]): FiredMap {
  const now = new Map(allReminders(items).map((r) => [r.key, r.at]))
  const out: FiredMap = {}
  for (const [key, at] of Object.entries(fired)) {
    if (now.get(key) === at) out[key] = at
  }
  return out
}

/** Next reminder time after `now`, to schedule an exact timer. */
export function nextReminderAt(items: ItemRecord[], now: number): number | null {
  let next: number | null = null
  for (const r of allReminders(items)) {
    if (r.at > now && (next === null || r.at < next)) next = r.at
  }
  return next
}
