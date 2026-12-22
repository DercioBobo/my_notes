import { onBeforeUnmount, watch, type Ref } from 'vue'
import Sortable from 'sortablejs'

/** True while a row is really being dragged (it moved), so a long press doesn't also pick it. */
export const dragging = { now: false }

/**
 * SortableJS's destroy() during a drag (e.g. a long press switched on picking items) leaves its
 * floating copy of the row on screen and the row lifted. Clear both.
 */
function cleanUp(node: HTMLElement) {
  document.querySelectorAll('.sortable-fallback').forEach((e) => e.remove())
  node
    .querySelectorAll<HTMLElement>('.sortable-chosen, .sortable-ghost, .sortable-drag')
    .forEach((e) => {
      e.classList.remove('sortable-chosen', 'sortable-ghost', 'sortable-drag')
      e.style.transform = ''
      e.style.willChange = ''
    })
  dragging.now = false
}

/**
 * Drag-to-reorder for a list of elements rendered by Vue.
 * SortableJS moves the DOM node; we put it back and let Vue re-render from the data,
 * so Vue's virtual DOM never gets out of sync.
 */
export function useSortable(
  el: Ref<HTMLElement | null>,
  onMove: (oldIndex: number, newIndex: number) => void,
  enabled: Ref<boolean>,
) {
  let sortable: Sortable | null = null

  function destroy() {
    const node = sortable?.el
    sortable?.destroy()
    sortable = null
    if (node) cleanUp(node)
  }

  watch(
    [el, enabled],
    ([node, on]) => {
      destroy()
      if (!node || !on) return
      sortable = Sortable.create(node, {
        animation: 180,
        easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        // Long-press to drag on touch screens, so swipes and scrolling still work.
        delay: 220,
        delayOnTouchOnly: true,
        touchStartThreshold: 6,
        // The floating copy appears only once the finger really moves (not for a shaky hold).
        fallbackTolerance: 8,
        fallbackClass: 'sortable-fallback',
        filter: '[data-no-drag]',
        preventOnFilter: false,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        dragClass: 'sortable-drag',
        onMove() {
          dragging.now = true
        },
        onEnd(evt) {
          dragging.now = false
          const { oldIndex, newIndex, item, from } = evt
          if (oldIndex === undefined || newIndex === undefined || oldIndex === newIndex) return
          // Undo the DOM move; Vue will render the new order from the data.
          from.removeChild(item)
          from.insertBefore(item, from.children[oldIndex] ?? null)
          onMove(oldIndex, newIndex)
        },
      })
    },
    { immediate: true, flush: 'post' },
  )

  onBeforeUnmount(destroy)
}

/** Neighbour sort values for an element moved from `oldIndex` to `newIndex`. */
export function neighbours<T>(
  list: readonly T[],
  oldIndex: number,
  newIndex: number,
  key: (x: T) => number,
): { moved: T | undefined; before: number | null; after: number | null } {
  const copy = [...list]
  const [moved] = copy.splice(oldIndex, 1)
  if (moved !== undefined) copy.splice(newIndex, 0, moved)
  const prev = copy[newIndex - 1]
  const next = copy[newIndex + 1]
  return {
    moved,
    before: prev === undefined ? null : key(prev),
    after: next === undefined ? null : key(next),
  }
}
