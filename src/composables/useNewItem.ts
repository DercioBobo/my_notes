import { useRoute, useRouter } from 'vue-router'
import { createBlankItem } from '@/db/repo'
import { INBOX_ID, type Scope } from '@/db/types'
import { scopeFromRoute, scopeRoute } from '@/lib/routes'
import { useDataStore } from '@/stores/data'
import { useSettingsStore } from '@/stores/settings'
import { useTabsStore } from '@/stores/tabs'
import { useUiStore } from '@/stores/ui'
import { TABS_QUERY } from '@/composables/useItemActions'

/**
 * iPhone shows the keyboard only when a field takes focus during the tap itself, and the editor
 * opens a moment later. A hidden field holds the keyboard until then.
 */
export function holdKeyboard() {
  if (!window.matchMedia('(pointer: coarse)').matches) return
  const el = document.createElement('input')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;pointer-events:none'
  document.body.append(el)
  el.focus({ preventScroll: true })
  setTimeout(() => el.remove(), 1500)
}

/** Below Tailwind's md: the phone layout. */
export const PHONE_QUERY = '(max-width: 767.98px)'

/** New items that open in the editor straight away. */
export function useNewItem() {
  const route = useRoute()
  const router = useRouter()
  const data = useDataStore()
  const settings = useSettingsStore()
  const tabs = useTabsStore()
  const ui = useUiStore()

  /** Opens an item that was just saved. With several tabs open it gets its own tab. */
  async function openCreated(id: string, scope: Scope, focus: 'title' | 'note', newTab = false) {
    await data.whenItem(id)
    if (focus === 'note') ui.focusBodyFor = id
    const wide = window.matchMedia(TABS_QUERY).matches
    if (wide && (newTab || tabs.ids.length > 1)) tabs.openNew(id)
    ui.selectedId = id
    await router.push(scopeRoute(scope, id))
  }

  /**
   * The + button and the C key. Phones: the add sheet. Otherwise a note: an empty note, opened with the cursor in its title.
   * A task: the cursor goes to the capture bar instead (a task is usually just its title, and
   * Enter there saves it without opening, like any captured task).
   * `newTab` (the tabs' + button) always opens an empty item.
   */
  async function createAndOpen(newTab = false) {
    holdKeyboard()
    // Phones: the sheet at the bottom (see AddSheet).
    if (!newTab && window.matchMedia(PHONE_QUERY).matches) {
      if (route.name !== 'list' && route.name !== 'view') {
        await router.push(scopeRoute({ kind: 'list', id: INBOX_ID }))
      }
      ui.addSheetOpen = true
      return
    }
    const inList = route.name === 'list' || route.name === 'view'
    let scope: Scope = inList ? scopeFromRoute(route) : { kind: 'list', id: INBOX_ID }
    // New items don't belong in Completed or Trash.
    if (scope.kind === 'view' && (scope.id === 'completed' || scope.id === 'trash')) {
      scope = { kind: 'list', id: INBOX_ID }
    }
    const view = scope.kind === 'view' ? scope.id : null
    const kind = view === 'notes' ? 'note' : view === 'tasks' ? 'task' : settings.captureKind
    if (kind === 'task' && !newTab) {
      // Completed, Trash and Settings have no capture bar: the Inbox has.
      if (!document.querySelector('[data-capture-input]')) {
        await router.push(scopeRoute({ kind: 'list', id: INBOX_ID }))
      }
      ui.focusCapture()
      return
    }
    try {
      const item = await createBlankItem(
        scope.kind === 'list' && data.listExists(scope.id) ? scope.id : INBOX_ID,
        kind,
        view === 'pinned',
      )
      ui.blankItems.add(item.id)
      await openCreated(item.id, scope, 'title', newTab)
    } catch (e) {
      console.error(e)
      ui.toast('Could not save. Please try again.')
    }
  }

  return { createAndOpen, openCreated }
}
