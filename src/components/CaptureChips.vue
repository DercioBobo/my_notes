<script setup lang="ts">
import { Bell, CircleCheck, StickyNote, X } from '@lucide/vue'
import type { ItemKind } from '@/db/types'

/** Shown while typing in the capture bar: the reminder it will get, and Task / Note. */
defineProps<{
  kind: ItemKind
  whenLabel: string | null
  /** The words read as the time when they had no "@": then × keeps them as text. */
  whenPlain?: string | null
}>()
const emit = defineEmits<{ setKind: [kind: ItemKind]; ignoreWhen: [] }>()
</script>

<template>
  <div class="flex items-center gap-2">
    <span
      v-if="whenLabel"
      class="flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[12px] font-medium whitespace-nowrap text-accent"
      data-capture-when
    >
      <Bell :size="12" aria-hidden="true" />{{ whenLabel }}
      <button
        v-if="whenPlain"
        type="button"
        class="-mr-1 ml-0.5 flex size-4 items-center justify-center rounded-full hover:bg-accent/15"
        :aria-label="`Not a reminder: keep “${whenPlain}” as text`"
        :title="`Not a reminder: keep “${whenPlain}” as text`"
        data-capture-when-ignore
        @mousedown.prevent
        @click="emit('ignoreWhen')"
      >
        <X :size="11" aria-hidden="true" />
      </button>
    </span>
    <div
      class="flex shrink-0 rounded-full bg-fill p-0.5 text-[12px] font-medium"
      role="radiogroup"
      aria-label="Save as (Alt+N)"
      title="Save as a task or a note (Alt+N)"
      data-capture-type
    >
      <button
        v-for="k in ['task', 'note'] as const"
        :key="k"
        type="button"
        role="radio"
        :aria-checked="kind === k"
        class="flex h-6 items-center gap-1 rounded-full px-2 transition-colors"
        :class="kind === k ? 'bg-surface text-ink shadow-sm dark:bg-raised' : 'text-muted hover:text-ink'"
        @mousedown.prevent
        @click="emit('setKind', k)"
      >
        <CircleCheck v-if="k === 'task'" :size="12" aria-hidden="true" />
        <StickyNote v-else :size="12" aria-hidden="true" />
        {{ k === 'task' ? 'Task' : 'Note' }}
      </button>
    </div>
  </div>
</template>
