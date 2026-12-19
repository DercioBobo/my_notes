import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Toast {
  id: number
  message: string
  action?: { label: string; run: () => void }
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
  const toasts = ref<Toast[]>([])
  /** Number of open dialogs (shortcuts are paused while one is open). */
  const openModals = ref(0)
  /** Item whose reminder picker should open in the editor (from the "Custom…" menu entry). */
  const reminderPickerFor = ref<string | null>(null)
  let nextToast = 1

  function focusCapture() {
    captureFocusTick.value++
  }

  function toast(message: string, action?: Toast['action'], ms = 4000) {
    const id = nextToast++
    toasts.value = [...toasts.value.slice(-1), { id, message, action }]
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
    toasts,
    openModals,
    reminderPickerFor,
    focusCapture,
    toast,
    dismiss,
  }
})
