<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { ArchiveRestore, Check, Ellipsis, FileText, Pin, Trash2, X } from '@lucide/vue'
import RoundCheck from './RoundCheck.vue'
import type { ItemRecord } from '@/db/types'
import { INBOX_ID } from '@/db/types'
import { daysLeftInTrash } from '@/db/repo'
import { snippet } from '@/lib/text'
import { useDataStore } from '@/stores/data'
import { useMenuStore } from '@/stores/menu'
import { listColorVar, useItemActions } from '@/composables/useItemActions'
import { SWIPE_THRESHOLD, useSwipe } from '@/composables/useSwipe'

const props = defineProps<{
  item: ItemRecord
  selected?: boolean
  active?: boolean
  showList?: boolean
}>()
const emit = defineEmits<{ open: [] }>()

const data = useDataStore()
const menu = useMenuStore()
const actions = useItemActions()

// Only freshly captured items slide in (not every row on page load).
const isNew = Date.now() - props.item.createdAt < 1500
const inTrash = computed(() => !!props.item.deletedAt)
const preview = computed(() => snippet(props.item.bodyText))
const list = computed(() => {
  const id = data.effectiveListId(props.item)
  return id === INBOX_ID ? null : (data.listById.get(id) ?? null)
})
const checkColor = computed(() => (list.value ? listColorVar(list.value.color) : undefined))

// Show the tick for a moment before the item moves to "Completed".
const completing = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
const shownChecked = computed(() => props.item.completed || completing.value)

function onToggle() {
  if (props.item.completed) {
    actions.toggleComplete(props.item)
    return
  }
  if (completing.value) {
    clearTimeout(timer)
    completing.value = false
    return
  }
  completing.value = true
  timer = setTimeout(() => {
    actions.toggleComplete(props.item)
    completing.value = false
  }, 650)
}
onBeforeUnmount(() => {
  // Leaving the page mid-animation still completes the item.
  if (completing.value) {
    clearTimeout(timer)
    actions.toggleComplete(props.item)
  }
})

const swipe = useSwipe({
  onRight: inTrash.value ? undefined : () => onToggle(),
  onLeft: inTrash.value ? undefined : () => actions.trash(props.item),
})

function openMenu(e: MouseEvent) {
  menu.open({
    x: e.clientX,
    y: e.clientY,
    entries: actions.menuEntries(props.item),
    returnFocus: e.currentTarget as HTMLElement,
  })
}

function openMenuFromButton(e: MouseEvent) {
  menu.openAt(e.currentTarget as HTMLElement, actions.menuEntries(props.item))
}

function onClick() {
  if (swipe.swiping.value) return
  emit('open')
}
</script>

<template>
  <li
    class="relative overflow-hidden rounded-xl select-none"
    :class="{ 'row-in': isNew }"
    :data-id="item.id"
    @contextmenu.prevent="openMenu"
  >
    <!-- Swipe backgrounds (touch only) -->
    <div
      v-if="swipe.dx.value !== 0"
      class="absolute inset-0 flex items-center px-5 text-white"
      :class="swipe.dx.value > 0 ? 'justify-start bg-(--c-green)' : 'justify-end bg-danger'"
      aria-hidden="true"
    >
      <Check
        v-if="swipe.dx.value > 0"
        :size="22"
        :class="swipe.dx.value >= SWIPE_THRESHOLD ? 'scale-110' : 'opacity-70'"
        class="transition"
      />
      <Trash2
        v-else
        :size="20"
        :class="swipe.dx.value <= -SWIPE_THRESHOLD ? 'scale-110' : 'opacity-70'"
        class="transition"
      />
    </div>

    <div
      class="item-row group relative flex cursor-default items-start gap-2 rounded-xl py-2 pr-2 pl-1.5 transition-[background-color,opacity] duration-200 [touch-action:pan-y]"
      :class="[
        active ? 'bg-accent-soft' : selected ? 'bg-fill' : 'bg-surface hover:bg-fill/60',
        completing ? 'opacity-60' : '',
      ]"
      :style="{
        transform: swipe.dx.value ? `translateX(${swipe.dx.value}px)` : undefined,
        transition: swipe.dx.value ? 'none' : undefined,
      }"
      v-on="swipe.listeners"
      @click="onClick"
    >
      <RoundCheck
        v-if="!inTrash"
        :checked="shownChecked"
        :color="checkColor"
        :label="shownChecked ? `Mark ${item.title} as not done` : `Mark ${item.title} as done`"
        class="mt-px"
        @toggle="onToggle"
      />
      <div v-else class="flex size-7 shrink-0 items-center justify-center text-faint">
        <Trash2 :size="16" />
      </div>

      <div class="min-w-0 flex-1 py-[3px]">
        <div class="flex items-center gap-1.5">
          <span
            class="truncate text-[15px]"
            :class="item.completed && !completing ? 'text-muted' : 'text-ink'"
            >{{ item.title || 'Untitled' }}</span
          >
          <FileText
            v-if="item.bodyText"
            :size="13"
            class="shrink-0 text-faint"
            aria-label="Has a note"
          />
        </div>
        <p v-if="preview" class="mt-0.5 truncate text-[13px] text-muted">{{ preview }}</p>
        <p v-if="inTrash" class="mt-0.5 text-[12px] text-faint">
          {{ daysLeftInTrash(item.deletedAt as number) }} days left ·
          {{ list ? list.name : 'Inbox' }}
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-1 self-center">
        <span
          v-if="showList && !inTrash"
          class="hidden items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] text-muted sm:flex"
        >
          <span
            class="size-2 rounded-full"
            :style="{ background: list ? listColorVar(list.color) : 'var(--accent)' }"
          />
          {{ list ? list.name : 'Inbox' }}
        </span>
        <Pin
          v-if="item.pinned && !inTrash"
          :size="14"
          class="rotate-45 text-(--c-orange)"
          aria-label="Pinned"
        />
        <template v-if="inTrash">
          <button
            type="button"
            class="icon-btn size-8"
            title="Restore"
            aria-label="Restore"
            data-no-drag
            @click.stop="actions.restore(item)"
          >
            <ArchiveRestore :size="16" />
          </button>
          <button
            type="button"
            class="icon-btn size-8 hover:text-danger"
            title="Delete forever"
            aria-label="Delete forever"
            data-no-drag
            @click.stop="actions.purge(item)"
          >
            <X :size="16" />
          </button>
        </template>
        <button
          v-else
          type="button"
          class="icon-btn size-8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden"
          :aria-label="`Actions for ${item.title}`"
          data-no-drag
          @click.stop="openMenuFromButton"
        >
          <Ellipsis :size="16" />
        </button>
      </div>
    </div>
  </li>
</template>
