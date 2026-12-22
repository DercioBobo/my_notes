<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { AlarmClock, Hash, Pin, Sun } from '@lucide/vue'
import CaptureBar from './CaptureBar.vue'
import type { CaptureResult } from '@/db/repo'
import type { ItemKind } from '@/db/types'
import { useUiStore } from '@/stores/ui'

/**
 * Phones: the + button opens this sheet at the bottom, just above the keyboard, where the thumb
 * is. It holds the same capture bar as the top of the list (same #list, !, times, // …); the
 * buttons only add those words. Tasks: Enter saves and the sheet stays for the next one.
 * Notes: Enter saves and opens the note.
 */
const props = defineProps<{
  defaultListId: string
  forceKind?: ItemKind
  /** In the Today view everything goes to Today anyway. */
  inToday: boolean
  /** The Calendar: the chosen day, when the text gives no time. */
  defaultRemindAt?: number
  hint?: string
}>()
const emit = defineEmits<{ close: []; saved: [result: CaptureResult, stay: boolean] }>()
const ui = useUiStore()
const bar = ref<InstanceType<typeof CaptureBar> | null>(null)

// ------------------------------------------------------------ above the keyboard
/** How much of the bottom the keyboard covers (iPhone; Android shrinks the page instead). */
const keyboard = ref(0)
function measure() {
  const vv = window.visualViewport
  keyboard.value = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0
}
/** Chrome on Android reloads on a downward pull at the top of the page: not while the sheet is open. */
const root = document.documentElement
let overscroll = ''
onMounted(() => {
  overscroll = root.style.overscrollBehaviorY
  root.style.overscrollBehaviorY = 'none'
  ui.openModals++
  measure()
  window.visualViewport?.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('scroll', measure)
})
onBeforeUnmount(() => {
  root.style.overscrollBehaviorY = overscroll
  ui.openModals--
  window.visualViewport?.removeEventListener('resize', measure)
  window.visualViewport?.removeEventListener('scroll', measure)
})

// ------------------------------------------------------------ quick buttons
const text = ref('')
const WHEN = [
  { label: '6 PM today', token: '@today 6pm' },
  { label: 'Tomorrow 9 AM', token: '@tomorrow 9am' },
  { label: 'Next Mon 9 AM', token: '@next monday 9am' },
]
const has = (token: string) => ` ${text.value} `.includes(` ${token} `)
const without = (value: string, token: string) =>
  ` ${value} `.replace(` ${token} `, ' ').replace(/\s+/g, ' ').trim()

/** Adds the words, or takes them out again. One reminder at a time. */
function toggle(token: string, others: string[] = []) {
  let value = text.value
  if (has(token)) value = without(value, token)
  else {
    for (const o of others) value = without(value, o)
    value = `${value.trimEnd()} ${token}`.trimStart()
  }
  bar.value?.setText(value.endsWith('#') ? value : `${value} `)
}
const when = (token: string) =>
  toggle(
    token,
    WHEN.map((w) => w.token),
  )
/** "#" and the list names appear above (the same suggestions as when typing it). */
function pickList() {
  const value = text.value.trimEnd()
  bar.value?.setText(`${value}${value ? ' ' : ''}#`)
}
const today = ref(false)

// ------------------------------------------------------------ saved
const added = ref<string | null>(null)
function onSaved(result: CaptureResult, stay: boolean) {
  added.value = result.item.title || 'Untitled'
  emit('saved', result, stay)
  // A note opens to write more; a task leaves the sheet ready for the next one.
  if (result.item.kind === 'note' && !stay) emit('close')
}

// ------------------------------------------------------------ swipe down to close
/** Anywhere on the sheet but the text field (and the list suggestions); it follows the finger. */
let startY: number | null = null
let startAt = 0
const pull = ref(0)
const dragging = ref(false)
function onTouchStart(e: TouchEvent) {
  const target = e.target as HTMLElement
  if (e.touches.length !== 1 || target.closest('input, [role="listbox"]')) return
  startY = e.touches[0]!.clientY
  startAt = e.timeStamp
}
function onTouchMove(e: TouchEvent) {
  if (startY === null) return
  const dy = e.touches[0]!.clientY - startY
  // Not cancelable: the browser has already taken the gesture.
  if (e.cancelable) e.preventDefault()
  dragging.value = true
  pull.value = Math.max(0, dy)
}
function onTouchEnd(e: TouchEvent) {
  if (startY === null) return
  const fast = pull.value > 30 && e.timeStamp - startAt < 250
  if (pull.value > 70 || fast) emit('close')
  startY = null
  dragging.value = false
  pull.value = 0
}

const chip =
  'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors'
const chipClass = (on: boolean) =>
  on ? 'bg-accent text-on-accent' : 'bg-fill text-ink active:brightness-95'
const panelStyle = computed(() => ({
  bottom: `${keyboard.value}px`,
  transform: pull.value ? `translateY(${pull.value}px)` : undefined,
  transition: dragging.value ? 'none' : 'transform 0.2s var(--ease-ios)',
}))
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 touch-none bg-black/25 dark:bg-black/50"
      data-add-sheet-backdrop
      @pointerdown.self="emit('close')"
      @touchmove.self.prevent
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New item"
        class="sheet-up absolute inset-x-0 rounded-t-3xl border-t border-line bg-raised px-3 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl"
        :style="panelStyle"
        data-add-sheet
        @touchstart.passive="onTouchStart"
        @touchmove="onTouchMove"
        @touchend="onTouchEnd"
        @touchcancel="onTouchEnd"
      >
        <div class="flex h-6 touch-none items-center justify-center" aria-hidden="true">
          <span class="h-1.5 w-10 rounded-full bg-line" />
        </div>

        <CaptureBar
          ref="bar"
          :default-list-id="props.defaultListId"
          :force-kind="props.forceKind"
          :plan-today="props.inToday || today"
          :default-remind-at="props.defaultRemindAt"
          :hint="props.hint"
          suggest-up
          @saved="onSaved"
          @escape="emit('close')"
          @text="text = $event"
        />

        <div class="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Quick options">
          <button
            v-if="!props.inToday"
            type="button"
            :class="[chip, chipClass(today)]"
            :aria-pressed="today"
            @mousedown.prevent
            @click="today = !today"
          >
            <Sun :size="14" /> Add to Today
          </button>
          <button
            v-for="w in WHEN"
            :key="w.token"
            type="button"
            :class="[chip, chipClass(has(w.token))]"
            :aria-pressed="has(w.token)"
            @mousedown.prevent
            @click="when(w.token)"
          >
            <AlarmClock :size="14" /> {{ w.label }}
          </button>
          <button
            type="button"
            :class="[chip, chipClass(has('!'))]"
            :aria-pressed="has('!')"
            @mousedown.prevent
            @click="toggle('!')"
          >
            <Pin :size="14" /> Pin
          </button>
          <button
            type="button"
            :class="[chip, chipClass(false)]"
            @mousedown.prevent
            @click="pickList"
          >
            <Hash :size="14" /> List
          </button>
        </div>

        <p class="mt-2 min-h-[18px] truncate px-1 text-[12px] text-muted" aria-live="polite">
          <template v-if="added"
            >Added “{{ added }}”. Add another, or swipe down to close.</template
          >
        </p>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.sheet-up {
  animation: sheet-up 0.28s var(--ease-ios);
}
@keyframes sheet-up {
  from {
    transform: translateY(100%);
  }
}
</style>
