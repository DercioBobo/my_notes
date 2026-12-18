/** True when running inside the Tauri desktop app. */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** "Ctrl" on Windows/Linux, "⌘" on Apple devices. */
export const modKey = isMac ? '⌘' : 'Ctrl'

/** True when the keyboard focus is in a text field (so single-key shortcuts must not fire). */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return (
    el.isContentEditable ||
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT'
  )
}
