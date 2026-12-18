<script setup lang="ts">
/**
 * The small quick-capture window of the desktop app (Ctrl+Shift+Space from anywhere).
 * Enter saves and hides it, Esc hides it, clicking elsewhere hides it.
 * It writes to the same IndexedDB as the main window, which picks the item up instantly.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { CircleCheck } from '@lucide/vue'
import CaptureBar from '@/components/CaptureBar.vue'
import type { CaptureResult } from '@/db/repo'
import { useDataStore } from '@/stores/data'

const data = useDataStore()
const win = getCurrentWindow()
const bar = ref<InstanceType<typeof CaptureBar> | null>(null)
const saved = ref<string | null>(null)
let unlisten: (() => void) | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined

async function hide() {
  clearTimeout(hideTimer)
  saved.value = null
  await win.hide()
}

function onSaved(result: CaptureResult) {
  saved.value = result.listName
  hideTimer = setTimeout(hide, 450)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') hide()
}

onMounted(async () => {
  document.documentElement.classList.add('capture-window')
  data.start()
  window.addEventListener('keydown', onKeydown, true)
  unlisten = await win.onFocusChanged(({ payload: focused }) => {
    if (focused) bar.value?.focus()
    else hide()
  })
  bar.value?.focus()
})

onBeforeUnmount(() => {
  unlisten?.()
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <div class="p-3">
    <CaptureBar ref="bar" standalone @saved="onSaved" @escape="hide" />
    <Transition name="pop">
      <div
        v-if="saved"
        class="glass mx-auto mt-2 flex w-fit items-center gap-2 rounded-full px-4 py-2 text-[14px] text-ink"
        role="status"
      >
        <CircleCheck :size="16" class="text-(--c-green)" /> Saved to {{ saved }}
      </div>
    </Transition>
  </div>
</template>

<style>
html.capture-window,
html.capture-window body {
  background: transparent;
}
html.capture-window body::before {
  display: none;
}
</style>
