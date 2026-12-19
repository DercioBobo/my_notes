import { defineStore } from 'pinia'
import { shallowRef, type Component } from 'vue'

export interface MenuEntry {
  label: string
  icon?: Component
  /** Coloured dot shown instead of an icon (list colours). */
  dot?: string
  danger?: boolean
  checked?: boolean
  /** Shown as a keyboard hint on the right. */
  hint?: string
  run?: () => void
  /** Opens a second page of entries in the same menu (e.g. "Move to…"). */
  children?: () => MenuEntry[]
}

export interface OpenMenu {
  x: number
  y: number
  entries: MenuEntry[]
  /** Element to give focus back to when the menu closes. */
  returnFocus?: HTMLElement | null
  /** Top of the button it opened from: when there is no room below, it opens above that. */
  anchorTop?: number
}

/** One context menu for the whole app (right-click or "…" buttons). */
export const useMenuStore = defineStore('menu', () => {
  const current = shallowRef<OpenMenu | null>(null)

  function open(menu: OpenMenu) {
    current.value = menu
  }

  /** Opens a menu below a button. */
  function openAt(el: HTMLElement, entries: MenuEntry[]) {
    const r = el.getBoundingClientRect()
    current.value = { x: r.right, y: r.bottom + 4, anchorTop: r.top, entries, returnFocus: el }
  }

  function close() {
    const el = current.value?.returnFocus
    current.value = null
    el?.focus?.()
  }

  return { current, open, openAt, close }
})
