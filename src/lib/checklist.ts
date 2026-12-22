import type { JSONContent } from '@tiptap/vue-3'

/**
 * Subtasks: the checklist boxes in an item's note ("[ ] Book flights"), nested ones included.
 * The row shows "2/5", and the editor offers to tick the task off when the last box is ticked.
 */
export interface Progress {
  done: number
  total: number
}

export function checklistProgress(doc: JSONContent | null | undefined): Progress | null {
  if (!doc) return null
  let done = 0
  let total = 0
  const walk = (node: JSONContent) => {
    if (node.type === 'taskItem') {
      total++
      if (node.attrs?.checked) done++
    }
    node.content?.forEach(walk)
  }
  walk(doc)
  return total ? { done, total } : null
}

/** The last open box was just ticked. */
export function justFinished(before: Progress | null, after: Progress | null): boolean {
  return !!after && after.done === after.total && !!before && before.done < before.total
}
