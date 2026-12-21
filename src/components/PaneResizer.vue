<script setup lang="ts">
/** The line between the list and the open item: drag it (or use ← →), double-click to reset. */
import { ref } from 'vue'

/** Width of the pane this sits in, in % of its container. Null: automatic. */
const width = defineModel<number | null>({ required: true })

// The same limits as the CSS clamp() in MainView.
const MIN_PANE = 360
const MIN_LIST = 320

const el = ref<HTMLElement | null>(null)
const dragging = ref(false)
/** Distance from the pointer to the line when the drag starts, so the line does not jump. */
let grab = 0

const pane = () => el.value?.parentElement as HTMLElement
const box = () => pane().parentElement!.getBoundingClientRect()

function set(px: number) {
  const total = box().width
  width.value = (Math.max(MIN_PANE, Math.min(total - MIN_LIST, px)) / total) * 100
}

function start(e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  el.value?.setPointerCapture(e.pointerId)
  grab = e.clientX - pane().getBoundingClientRect().left
  dragging.value = true
}
function move(e: PointerEvent) {
  if (dragging.value) set(box().right - e.clientX + grab)
}
function onKey(e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  e.stopPropagation()
  set(pane().getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 24 : -24))
}
</script>

<template>
  <!-- Just inside the pane, so it does not cover the list's scrollbar. -->
  <div
    ref="el"
    class="group/resize absolute inset-y-0 -left-0.5 z-20 w-2 cursor-col-resize touch-none"
    role="separator"
    aria-orientation="vertical"
    aria-label="Resize the open item"
    :aria-valuenow="width === null ? undefined : Math.round(width)"
    tabindex="0"
    title="Drag to resize, double-click to reset"
    @pointerdown="start"
    @pointermove="move"
    @pointerup="dragging = false"
    @pointercancel="dragging = false"
    @dblclick="width = null"
    @keydown="onKey"
  >
    <div
      class="h-full w-[3px] transition-colors group-hover/resize:bg-accent"
      :class="dragging ? 'bg-accent' : ''"
    />
  </div>
</template>
