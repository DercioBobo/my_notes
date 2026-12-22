import { onBeforeUnmount, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { INBOX_ID, type Scope } from '@/db/types'
import { isTyping } from '@/lib/platform'
import { sameScope, scopeFromRoute, scopeRoute } from '@/lib/routes'
import { useDataStore } from '@/stores/data'
import { useMenuStore } from '@/stores/menu'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'
import { useNewItem } from '@/composables/useNewItem'

/** App-wide shortcuts. Item shortcuts (j/k/x/…) live in MainView. */
export function useGlobalShortcuts() {
  const ui = useUiStore()
  const settings = useSettingsStore()
  const data = useDataStore()
  const menu = useMenuStore()
  const router = useRouter()
  const route = useRoute()
  const { createAndOpen } = useNewItem()

  /** Sidebar order, used by [ and ]. */
  function navOrder(): Scope[] {
    return [
      { kind: 'list', id: INBOX_ID },
      ...data.lists.map((l): Scope => ({ kind: 'list', id: l.id })),
      { kind: 'view', id: 'today' },
      { kind: 'view', id: 'all' },
      { kind: 'view', id: 'scheduled' },
      { kind: 'view', id: 'pinned' },
      { kind: 'view', id: 'tasks' },
      { kind: 'view', id: 'notes' },
      { kind: 'view', id: 'completed' },
      { kind: 'view', id: 'trash' },
    ]
  }

  function go(scope: Scope | undefined) {
    if (scope) router.push(scopeRoute(scope))
  }

  async function focusCapture() {
    // Completed, Trash and Settings have no capture bar: go to the Inbox (it focuses on mount).
    if (!document.querySelector('[data-capture-input]')) {
      await router.push(scopeRoute({ kind: 'list', id: INBOX_ID }))
    }
    ui.focusCapture()
  }

  function onKeydown(e: KeyboardEvent) {
    // Sign-in and shared notes are not part of the app itself.
    if (route.meta.public) return
    const mod = e.ctrlKey || e.metaKey

    // Works everywhere, even while typing.
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      menu.close()
      ui.cheatSheetOpen = false
      ui.searchOpen = !ui.searchOpen
      return
    }
    if (mod && !e.altKey && e.key === '\\') {
      e.preventDefault()
      settings.sidebarHidden = !settings.sidebarHidden
      return
    }
    if (mod && e.key === ',') {
      e.preventDefault()
      router.push('/settings')
      return
    }

    if (e.defaultPrevented || mod || e.altKey) return
    if (isTyping(e.target) || ui.openModals > 0 || menu.current) return

    if (e.key === '?') {
      e.preventDefault()
      ui.cheatSheetOpen = true
    } else if (e.key === '/' || e.key === 'n') {
      e.preventDefault()
      focusCapture()
    } else if (e.key === 'c') {
      e.preventDefault()
      createAndOpen()
    } else if (/^[1-9]$/.test(e.key)) {
      const n = Number(e.key)
      if (n === 1) go({ kind: 'list', id: INBOX_ID })
      else {
        const list = data.lists[n - 2]
        if (list) go({ kind: 'list', id: list.id })
      }
    } else if (e.key === '[' || e.key === ']') {
      const order = navOrder()
      const here =
        route.name === 'list' || route.name === 'view' ? scopeFromRoute(route) : order[0]!
      const i = order.findIndex((s) => sameScope(s, here))
      const next = (i + (e.key === ']' ? 1 : -1) + order.length) % order.length
      go(order[next])
    }
  }

  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

  return { focusCapture }
}
