import type { ItemRecord } from '@/db/types'

/**
 * Which reminders should alert now. Pure logic, so it can be tested.
 *
 * Each device remembers which reminders it has already shown (item id -> reminder time), so a
 * reminder alerts once per device. Changing the time makes it alert again.
 * Reminders that were missed by more than MISSED_LIMIT (the app was closed) don't alert;
 * they are shown in red in the list instead.
 */

export const MISSED_LIMIT = 12 * 60 * 60 * 1000

export type FiredMap = Record<string, number>

export function dueReminders(
  items: ItemRecord[],
  fired: FiredMap,
  now: number,
): { alert: ItemRecord[]; skip: ItemRecord[] } {
  const alert: ItemRecord[] = []
  const skip: ItemRecord[] = []
  for (const item of items) {
    const at = item.remindAt
    if (at === null || at > now) continue
    if (item.deletedAt || item.purged || item.completed) continue
    if (fired[item.id] === at) continue
    if (now - at > MISSED_LIMIT) skip.push(item)
    else alert.push(item)
  }
  alert.sort((a, b) => (a.remindAt as number) - (b.remindAt as number))
  return { alert, skip }
}

/** Removes entries for items that no longer exist or whose reminder changed. */
export function pruneFired(fired: FiredMap, items: ItemRecord[]): FiredMap {
  const byId = new Map(items.map((i) => [i.id, i]))
  const out: FiredMap = {}
  for (const [id, at] of Object.entries(fired)) {
    if (byId.get(id)?.remindAt === at) out[id] = at
  }
  return out
}

/** Next reminder time after `now`, to schedule an exact timer. */
export function nextReminderAt(items: ItemRecord[], now: number): number | null {
  let next: number | null = null
  for (const i of items) {
    if (i.remindAt === null || i.remindAt <= now || i.completed || i.deletedAt || i.purged) continue
    if (next === null || i.remindAt < next) next = i.remindAt
  }
  return next
}
