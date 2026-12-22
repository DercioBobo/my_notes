<script setup lang="ts">
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-5"
    role="status"
    aria-live="polite"
  >
    <TransitionGroup name="pop">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="pointer-events-auto flex items-center gap-3 rounded-full bg-[#1c1c1e]/90 py-2 pr-2 pl-4 text-[14px] text-white shadow-lg backdrop-blur dark:bg-[#3a3a3c]/90"
        :class="t.action ? '' : 'pr-4'"
      >
        <span>{{ t.message }}</span>
        <button
          v-if="t.extra"
          type="button"
          class="rounded-full px-3 py-1 font-semibold text-[#64b5ff] hover:bg-white/10"
          @click="(t.extra.run(), ui.dismiss(t.id))"
        >
          {{ t.extra.label }}
        </button>
        <button
          v-if="t.action"
          type="button"
          class="rounded-full px-3 py-1 font-semibold text-[#64b5ff] hover:bg-white/10"
          @click="(t.action.run(), ui.dismiss(t.id))"
        >
          {{ t.action.label }}
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
