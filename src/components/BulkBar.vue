<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArchiveRestore,
  Bell,
  CircleCheck,
  FolderInput,
  Pin,
  SquareCheck,
  StickyNote,
  Trash2,
  X,
} from '@lucide/vue'
import ReminderPicker from './ReminderPicker.vue'
import { useBulkActions } from '@/composables/useBulkActions'
import { useMenuStore } from '@/stores/menu'
import { useUiStore } from '@/stores/ui'

/** Shown while items are selected: one action for all of them. */
const props = defineProps<{ inTrash: boolean; total: number }>()
const emit = defineEmits<{ selectAll: [] }>()

const ui = useUiStore()
const menu = useMenuStore()
const bulk = useBulkActions()
const count = computed(() => ui.marked.length)
const items = computed(() => bulk.picked())
const allTasksDone = computed(() => {
  const tasks = items.value.filter((i) => i.kind === 'task')
  return tasks.length > 0 && tasks.every((i) => i.completed)
})
const allPinned = computed(() => items.value.length > 0 && items.value.every((i) => i.pinned))
const allNotes = computed(
  () => items.value.length > 0 && items.value.every((i) => i.kind === 'note'),
)
const pickerOpen = ref(false)

function openMove(e: MouseEvent) {
  menu.openAt(e.currentTarget as HTMLElement, bulk.moveEntries())
}
function openRemind(e: MouseEvent) {
  menu.openAt(
    e.currentTarget as HTMLElement,
    bulk.remindEntries(() => (pickerOpen.value = true)),
  )
}
function openKind(e: MouseEvent) {
  menu.openAt(e.currentTarget as HTMLElement, [
    { label: 'Make them tasks', icon: SquareCheck, run: () => bulk.setKind('task') },
    { label: 'Make them notes', icon: StickyNote, run: () => bulk.setKind('note') },
  ])
}
</script>

<template>
  <div
    class="glass fixed inset-x-2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-max items-center gap-0.5 rounded-2xl p-1.5 shadow-xl"
    role="toolbar"
    :aria-label="`${count} selected`"
    data-bulk-bar
  >
    <button
      type="button"
      class="icon-btn size-9"
      aria-label="Clear selection (Esc)"
      title="Clear selection (Esc)"
      @click="ui.clearMarked()"
    >
      <X :size="18" />
    </button>
    <span class="px-1.5 text-[14px] font-semibold whitespace-nowrap tabular-nums" aria-live="polite"
      >{{ count }} selected</span
    >
    <button
      v-if="count < props.total"
      type="button"
      class="hidden h-9 rounded-xl px-2.5 text-[13px] font-medium text-accent hover:bg-fill sm:block"
      @click="emit('selectAll')"
    >
      Select all
    </button>
    <span class="mx-1 h-6 w-px bg-line" aria-hidden="true" />

    <fieldset :disabled="!count" class="contents">
      <template v-if="inTrash">
        <button type="button" class="bulk-btn" @click="bulk.restore()">
          <ArchiveRestore :size="17" /><span>Restore</span>
        </button>
        <button type="button" class="bulk-btn text-danger" @click="bulk.purge()">
          <X :size="17" /><span>Delete forever</span>
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="bulk-btn"
          :title="allTasksDone ? 'Mark as not done (X)' : 'Mark as done (X)'"
          @click="bulk.toggleDone()"
        >
          <CircleCheck :size="17" /><span>{{ allTasksDone ? 'Not done' : 'Done' }}</span>
        </button>
        <button
          type="button"
          class="bulk-btn"
          :title="allPinned ? 'Unpin (P)' : 'Pin (P)'"
          @click="bulk.togglePin()"
        >
          <Pin :size="17" /><span>{{ allPinned ? 'Unpin' : 'Pin' }}</span>
        </button>
        <button
          type="button"
          class="bulk-btn"
          title="Move to list (M)"
          data-bulk-move
          @click="openMove"
        >
          <FolderInput :size="17" /><span>Move</span>
        </button>
        <div class="relative">
          <button
            type="button"
            class="bulk-btn"
            title="Remind me (R)"
            data-bulk-remind
            @click="openRemind"
          >
            <Bell :size="17" /><span>Remind</span>
          </button>
          <template v-if="pickerOpen">
            <div class="fixed inset-0 z-30" @click="pickerOpen = false" />
            <ReminderPicker
              class="absolute right-0 bottom-full z-40 mb-2 sm:right-auto sm:left-1/2 sm:-translate-x-1/2"
              :remind-at="null"
              @set="(at) => bulk.remind(at)"
              @close="pickerOpen = false"
            />
          </template>
        </div>
        <button
          type="button"
          class="bulk-btn"
          title="Task or note (T)"
          data-bulk-kind
          @click="openKind"
        >
          <StickyNote v-if="!allNotes" :size="17" /><SquareCheck v-else :size="17" /><span
            >Type</span
          >
        </button>
        <button
          type="button"
          class="bulk-btn text-danger"
          title="Delete (Del)"
          @click="bulk.trash()"
        >
          <Trash2 :size="17" /><span>Delete</span>
        </button>
      </template>
    </fieldset>
  </div>
</template>

<style scoped>
@reference '../assets/main.css';

.bulk-btn {
  @apply flex h-9 items-center gap-1.5 rounded-xl px-2 text-[13px] font-medium transition-colors hover:bg-fill disabled:opacity-40 disabled:hover:bg-transparent sm:px-2.5;
}
.bulk-btn span {
  @apply sr-only md:not-sr-only;
}
</style>
