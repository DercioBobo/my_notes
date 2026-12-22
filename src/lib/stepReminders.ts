import type { ItemRecord } from '@/db/types'

/**
 * Reminders on checklist lines inside a note ("Book flights @fri 9am"). They live in the note
 * itself, as attributes of the line (remindAt, and rid: the line's id), so they sync with it.
 * The server reads them from the note too (supabase/schema.sql, my_notes_due_reminders).
 */
export interface StepReminder {
  /** The line's id, kept while the line exists. */
  id: string
  at: number
  /** The line's text, for the notification and the row. */
  text: string
}

interface Node {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: Node[]
}

const textOf = (n: Node | undefined): string =>
  n ? (n.text ?? '') + (n.content ?? []).map(textOf).join('') : ''

const cache = new WeakMap<object, StepReminder[]>()

/** The open (unticked) checklist lines with a reminder, soonest first. */
export function stepReminders(body: unknown): StepReminder[] {
  if (!body || typeof body !== 'object') return []
  const hit = cache.get(body)
  if (hit) return hit
  const out: StepReminder[] = []
  const walk = (n: Node) => {
    if (n.type === 'taskItem') {
      const at = n.attrs?.remindAt
      const id = n.attrs?.rid
      if (typeof at === 'number' && typeof id === 'string' && !n.attrs?.checked) {
        // The line's own text, not its nested lines.
        const text = textOf(n.content?.find((c) => c.type === 'paragraph')).trim()
        out.push({ id, at, text })
      }
    }
    n.content?.forEach(walk)
  }
  walk(body as Node)
  out.sort((a, b) => a.at - b.at)
  cache.set(body, out)
  return out
}

const open = (i: ItemRecord) => !i.completed && !i.deletedAt && !i.purged

/** The item's step reminders, none for done or deleted items. */
export const itemSteps = (i: ItemRecord): StepReminder[] => (open(i) ? stepReminders(i.body) : [])

/** The step to show on the row: the earliest one (late ones first, so they are not missed). */
export const firstStep = (i: ItemRecord): StepReminder | null => itemSteps(i)[0] ?? null

/** The item's earliest reminder, its own or a step's (Scheduled and Today order by it). */
export function firstReminderAt(i: ItemRecord): number | null {
  const step = firstStep(i)?.at ?? null
  if (i.remindAt === null) return step
  return step === null ? i.remindAt : Math.min(i.remindAt, step)
}

/** Key of one reminder: the item's own, or one of its steps. */
export const reminderKey = (itemId: string, stepId?: string) =>
  stepId ? `${itemId}#${stepId}` : itemId
