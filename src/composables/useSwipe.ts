import { ref } from 'vue'

export const SWIPE_THRESHOLD = 80

/**
 * Horizontal swipe on touch screens (like iOS lists): swipe right / left past the
 * threshold to run an action. Mouse and pen are ignored. Vertical scrolling still works
 * because rows use `touch-action: pan-y`.
 */
export function useSwipe(handlers: {
  onRight?: () => void
  onLeft?: () => void
  /** Swipes are ignored while this returns false (e.g. while selecting items). */
  enabled?: () => boolean
}) {
  const dx = ref(0)
  const swiping = ref(false)
  let startX = 0
  let startY = 0
  let tracking = false
  let pointerId = -1

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType !== 'touch') return
    if (handlers.enabled && !handlers.enabled()) return
    tracking = true
    swiping.value = false
    startX = e.clientX
    startY = e.clientY
    pointerId = e.pointerId
  }

  function onPointerMove(e: PointerEvent) {
    if (!tracking || e.pointerId !== pointerId) return
    const x = e.clientX - startX
    const y = e.clientY - startY
    if (!swiping.value) {
      if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) {
        tracking = false // vertical scroll wins
        return
      }
      if (Math.abs(x) < 10) return
      swiping.value = true
      ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    }
    const allowed = (x > 0 && handlers.onRight) || (x < 0 && handlers.onLeft)
    // Rubber band past the threshold.
    const mag = Math.abs(x)
    const eased = mag > SWIPE_THRESHOLD ? SWIPE_THRESHOLD + (mag - SWIPE_THRESHOLD) * 0.35 : mag
    dx.value = allowed ? Math.sign(x) * eased : 0
  }

  function finish() {
    if (swiping.value) {
      if (dx.value >= SWIPE_THRESHOLD) handlers.onRight?.()
      else if (dx.value <= -SWIPE_THRESHOLD) handlers.onLeft?.()
    }
    tracking = false
    dx.value = 0
    // Keep `swiping` true for this tick so the click that follows is ignored.
    setTimeout(() => (swiping.value = false), 0)
  }

  return {
    dx,
    swiping,
    listeners: {
      pointerdown: onPointerDown,
      pointermove: onPointerMove,
      pointerup: finish,
      pointercancel: finish,
    },
  }
}
