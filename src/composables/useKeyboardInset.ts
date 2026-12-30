import { onBeforeUnmount, onMounted } from 'vue'

/**
 * iPhone Safari does not shrink the page when the keyboard opens (it ignores
 * `interactive-widget=resizes-content`), so text typed near the bottom ends up behind the
 * keyboard. This keeps `--kb` on <html> set to the keyboard's height, and calls `onChange`
 * when it moves, so a scroller can leave room for it and bring the cursor back into view.
 */
export function useKeyboardInset(onChange?: () => void) {
  const vv = window.visualViewport
  if (!vv) return

  const update = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))
    document.documentElement.style.setProperty('--kb', `${kb}px`)
    onChange?.()
  }

  onMounted(() => {
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    update()
  })
  onBeforeUnmount(() => {
    vv.removeEventListener('resize', update)
    vv.removeEventListener('scroll', update)
    document.documentElement.style.removeProperty('--kb')
  })
}

/** Bottom of the part of the screen the keyboard does not cover, in client coordinates. */
export function visibleBottom(): number {
  const vv = window.visualViewport
  return vv ? vv.offsetTop + vv.height : window.innerHeight
}
