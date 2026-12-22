import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { ItemKind } from '@/db/types'
import { isSortBy, type SortBy } from '@/lib/sortItems'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'my-notes:theme'

function readTheme(): Theme {
  const v = localStorage.getItem(KEY)
  return v === 'light' || v === 'dark' ? v : 'system'
}

/** Applies the theme to <html>. Also used before the app mounts to avoid a flash. */
export function applyTheme(theme: Theme = readTheme()) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? '#000000' : '#f2f2f7')
}

const KIND_KEY = 'my-notes:capture-kind'
const OPEN_KEY = 'my-notes:open-after-capture'
const SIDEBAR_KEY = 'my-notes:sidebar-hidden'
const EDITOR_KEY = 'my-notes:editor-width'
const PLAIN_KEY = 'my-notes:plain-times'
const SORT_KEY = 'my-notes:sort'
const STEP_KEY = 'my-notes:step-reminders'

function readEditorWidth(): number | null {
  const v = Number(localStorage.getItem(EDITOR_KEY))
  return v > 0 && v < 100 ? v : null
}

export const useSettingsStore = defineStore('settings', () => {
  const theme = ref<Theme>(readTheme())
  /** What the capture bar makes when the text doesn't say: a task or a note. Per device. */
  const captureKind = ref<ItemKind>(localStorage.getItem(KIND_KEY) === 'note' ? 'note' : 'task')

  /** Open an item right after it is captured, to add details. Per device. */
  const openAfterCapture = ref(localStorage.getItem(OPEN_KEY) !== 'no')

  /** Read reminder times from ordinary words, without "@" ("call mom tomorrow 9am"). */
  const plainTimes = ref(localStorage.getItem(PLAIN_KEY) !== 'no')

  /** "@fri 9am" at the end of a checklist line in a note: a reminder for that line. Per device. */
  const stepReminders = ref(localStorage.getItem(STEP_KEY) !== 'no')

  /** Order of lists and of All, Pinned, Tasks and Notes. Per device. */
  const savedSort = localStorage.getItem(SORT_KEY)
  const sortBy = ref<SortBy>(isSortBy(savedSort) ? savedSort : 'updated')

  /** Computer: the sidebar is collapsed. Per device. */
  const sidebarHidden = ref(localStorage.getItem(SIDEBAR_KEY) === 'yes')
  /** Computer: width of the open item, in % of the list and item together. Null: automatic. */
  const editorWidth = ref<number | null>(readEditorWidth())

  watch(theme, (t) => {
    localStorage.setItem(KEY, t)
    applyTheme(t)
  })
  watch(captureKind, (k) => localStorage.setItem(KIND_KEY, k))
  watch(openAfterCapture, (on) => localStorage.setItem(OPEN_KEY, on ? 'yes' : 'no'))
  watch(plainTimes, (on) => localStorage.setItem(PLAIN_KEY, on ? 'yes' : 'no'))
  watch(sortBy, (s) => localStorage.setItem(SORT_KEY, s))
  watch(stepReminders, (on) => localStorage.setItem(STEP_KEY, on ? 'yes' : 'no'))

  watch(sidebarHidden, (on) => localStorage.setItem(SIDEBAR_KEY, on ? 'yes' : 'no'))
  watch(editorWidth, (w) => {
    if (w === null) localStorage.removeItem(EDITOR_KEY)
    else localStorage.setItem(EDITOR_KEY, w.toFixed(2))
  })

  // Another window (the desktop quick-capture window) changed it.
  window.addEventListener('storage', (e) => {
    if (e.key === KIND_KEY) captureKind.value = e.newValue === 'note' ? 'note' : 'task'
    if (e.key === PLAIN_KEY) plainTimes.value = e.newValue !== 'no'
  })

  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => applyTheme(theme.value))

  return {
    theme,
    captureKind,
    openAfterCapture,
    plainTimes,
    stepReminders,
    sortBy,
    sidebarHidden,
    editorWidth,
  }
})
