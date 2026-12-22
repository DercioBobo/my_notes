import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  message: string
  action?: { label: string; run: () => void }
  /** A second button (reminders: Snooze). */
  extra?: { label: string; run: () => void }
}

/** Transient interface state (nothing here is saved). */
export const useUiStore = defineStore('ui', () => {
  /** Item highlighted with the keyboard (j/k). */
  const selectedId = ref<string | null>(null)
  const searchOpen = ref(false)
  const cheatSheetOpen = ref(false)
  /** Mobile sidebar drawer. */
  const sidebarOpen = ref(false)
  /** Incremented to ask the capture bar to take focus. */
  const captureFocusTick = ref(0)
  /** Phones: the sheet the + button opens. */
  const addSheetOpen = ref(false)
  const toasts = ref<Toast[]>([])
  /** Number of open dialogs (shortcuts are paused while one is open). */
  const openModals = ref(0)
  /** Item whose reminder picker should open in the editor (from the "Custom…" menu entry). */
  const reminderPickerFor = ref<string | null>(null)
  /** Item whose note should take the cursor when it opens (just captured: the title is there). */
  const focusBodyFor = ref<string | null>(null)
  /** Made with +: removed again if closed while still empty. */
  const blankItems = new Set<string>()
  /** Item whose share dialog is open. */
  const shareFor = ref<string | null>(null)
  /** Items picked for a bulk action (Ctrl/Shift+click, or Select mode on phones). */
  const marked = ref<string[]>([])
  /** Phones: tapping a row picks it instead of opening it. */
  const selectMode = ref(false)
  /** Where a Shift+click range starts. */
  const markAnchor = ref<string | null>(null)

  function clearMarked() {
    marked.value = []
    markAnchor.value = null
    selectMode.value = false
  }
  let nextToast = 1

  function focusCapture() {
    captureFocusTick.value++
  }

  function toast(message: string, action?: Toast['action'], ms = 4000, extra?: Toast['extra']) {
    const id = nextToast++
    toasts.value = [...toasts.value.slice(-1), { id, message, action, extra }]
    setTimeout(() => dismiss(id), ms)
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  return {
    selectedId,
    searchOpen,
    cheatSheetOpen,
    sidebarOpen,
    captureFocusTick,
    addSheetOpen,
    toasts,
    openModals,
    reminderPickerFor,
    focusBodyFor,
    blankItems,
    shareFor,
    marked,
    selectMode,
    markAnchor,
    clearMarked,
    focusCapture,
    toast,
    dismiss,
  }
})
