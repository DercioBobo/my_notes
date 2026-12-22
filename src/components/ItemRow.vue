<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  ArchiveRestore,
  Bell,
  Check,
  Ellipsis,
  FileText,
  ListChecks,
  Pin,
  Link2,
  ListTodo,
  Repeat,
  StickyNote,
  Sun,
  Trash2,
  X,
} from '@lucide/vue'
import { formatRepeat } from '@/lib/repeat'
import { checklistProgress } from '@/lib/checklist'
import { firstStep } from '@/lib/stepReminders'
import { useSharesStore } from '@/stores/shares'
import { useUiStore } from '@/stores/ui'
import { dayKey } from '@/lib/today'
import RoundCheck from './RoundCheck.vue'
import type { ItemRecord } from '@/db/types'
import { INBOX_ID } from '@/db/types'
import { daysLeftInTrash } from '@/db/repo'
import { snippet } from '@/lib/text'
import { formatWhen } from '@/lib/when'
import { useNow } from '@/composables/useNow'
import { useDataStore } from '@/stores/data'
import { useMenuStore } from '@/stores/menu'
import { listColorVar, useItemActions } from '@/composables/useItemActions'
import { SWIPE_THRESHOLD, useSwipe } from '@/composables/useSwipe'
import { dragging } from '@/composables/useSortable'

const props = defineProps<{
  item: ItemRecord
  selected?: boolean
  active?: boolean
  showList?: boolean
  /** Picked for a bulk action. */
  marked?: boolean
  /** Some items are picked (or Select is on): a tap picks instead of opening. */
  selecting?: boolean
}>()
const emit = defineEmits<{ open: [e: MouseEvent]; openTab: []; mark: [] }>()

const data = useDataStore()
const menu = useMenuStore()
const actions = useItemActions()

// Only freshly captured items slide in (not every row on page load).
const isNew = Date.now() - props.item.createdAt < 1500
const inTrash = computed(() => !!props.item.deletedAt)
const isNote = computed(() => props.item.kind === 'note')
const now = useNow()
const reminder = computed(() => {
  const at = props.item.remindAt
  if (at === null || inTrash.value) return null
  return {
    label: formatWhen(at, now.value),
    overdue: at <= now.value && !props.item.completed,
    done: props.item.completed,
    repeat: props.item.repeat ? formatRepeat(props.item.repeat) : null,
  }
})
/** The earliest reminder on a checklist line in the note ("Book flights · Fri 9:00 AM"). */
const step = computed(() => {
  const s = inTrash.value ? null : firstStep(props.item)
  if (!s) return null
  return {
    text: s.text || 'Checklist line',
    label: formatWhen(s.at, now.value),
    overdue: s.at <= now.value,
  }
})
const plannedToday = computed(() => props.item.plannedOn === dayKey(now.value) && !inTrash.value)
const preview = computed(() => snippet(props.item.bodyText))
const shares = useSharesStore()
const ui = useUiStore()
/** Has a share link: the icon opens the share dialog, with the link to copy. */
const share = computed(() => (inTrash.value ? null : (shares.byItem.get(props.item.id) ?? null)))
const steps = computed(() => (inTrash.value ? null : checklistProgress(props.item.body)))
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
  onRight: inTrash.value || isNote.value ? undefined : () => onToggle(),
  onLeft: inTrash.value ? undefined : () => actions.trash(props.item),
  enabled: () => !props.selecting,
})

// Touch: press and hold a row to start picking items.
const LONG_PRESS_MS = 450
let pressTimer: ReturnType<typeof setTimeout> | undefined
let pressX = 0
let pressY = 0
let longPressed = false
function onPressStart(e: PointerEvent) {
  longPressed = false
  if (e.pointerType !== 'touch') return
  pressX = e.clientX
  pressY = e.clientY
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => {
    if (swipe.swiping.value || dragging.now) return
    longPressed = true
    navigator.vibrate?.(10)
    emit('mark')
  }, LONG_PRESS_MS)
}
function onPressMove(e: PointerEvent) {
  if (Math.abs(e.clientX - pressX) > 8 || Math.abs(e.clientY - pressY) > 8) clearTimeout(pressTimer)
}
function onPressEnd() {
  clearTimeout(pressTimer)
}
onBeforeUnmount(() => clearTimeout(pressTimer))

function rowEntries() {
  return [
    { label: props.marked ? 'Unselect' : 'Select', icon: ListChecks, run: () => emit('mark') },
    ...actions.menuEntries(props.item),
  ]
}

function openMenu(e: MouseEvent) {
  // A long press on Android also fires contextmenu: it already picked the item.
  if (longPressed) return
  menu.open({
    x: e.clientX,
    y: e.clientY,
    entries: rowEntries(),
    returnFocus: e.currentTarget as HTMLElement,
  })
}

function openMenuFromButton(e: MouseEvent) {
  menu.openAt(e.currentTarget as HTMLElement, rowEntries())
}

function onClick(e: MouseEvent) {
  if (swipe.swiping.value) return
  if (longPressed) {
    longPressed = false
    return
  }
  emit('open', e)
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
        marked || active ? 'bg-accent-soft' : selected ? 'bg-fill' : 'bg-surface hover:bg-fill/60',
        completing ? 'opacity-60' : '',
      ]"
      :style="{
        transform: swipe.dx.value ? `translateX(${swipe.dx.value}px)` : undefined,
        transition: swipe.dx.value ? 'none' : undefined,
      }"
      v-on="swipe.listeners"
      @pointerdown="onPressStart"
      @pointermove="onPressMove"
      @pointerup="onPressEnd"
      @pointercancel="onPressEnd"
      @click="onClick"
      @mousedown.middle.prevent
      @auxclick.middle.prevent="emit('openTab')"
    >
      <button
        v-if="selecting"
        type="button"
        role="checkbox"
        :aria-checked="!!marked"
        :aria-label="`Select ${item.title || 'Untitled'}`"
        class="flex size-7 shrink-0 items-center justify-center"
        data-no-drag
        data-mark
        @click.stop="emit('mark')"
      >
        <span
          class="flex size-[22px] items-center justify-center rounded-md border-[1.5px] transition-colors"
          :class="marked ? 'border-accent bg-accent text-white' : 'border-faint'"
        >
          <Check v-if="marked" :size="15" :stroke-width="3" />
        </span>
      </button>
      <div
        v-else-if="isNote && !inTrash"
        class="flex size-7 shrink-0 items-center justify-center"
        :style="{ color: checkColor ?? 'var(--accent)' }"
        aria-label="Note"
        role="img"
      >
        <StickyNote :size="18" />
      </div>
      <RoundCheck
        v-else-if="!inTrash"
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
          <span
            v-if="steps"
            class="flex shrink-0 items-center gap-0.5 text-[12px] tabular-nums"
            :class="steps.done === steps.total ? 'text-(--c-green)' : 'text-muted'"
            :aria-label="`${steps.done} of ${steps.total} steps done`"
            role="img"
            data-steps
          >
            <ListChecks :size="13" aria-hidden="true" />{{ steps.done }}/{{ steps.total }}
          </span>
          <FileText
            v-else-if="item.bodyText && !isNote"
            :size="13"
            class="shrink-0 text-faint"
            aria-label="Has a note"
          />
        </div>
        <p v-if="preview" class="mt-0.5 truncate text-[13px] text-muted">{{ preview }}</p>
        <p
          v-if="reminder"
          class="mt-0.5 flex items-center gap-1 text-[12px]"
          :class="reminder.overdue ? 'font-medium text-danger' : 'text-muted'"
        >
          <Bell :size="12" aria-hidden="true" />
          <span :class="{ 'line-through': reminder.done }">{{ reminder.label }}</span>
          <span v-if="reminder.overdue" class="sr-only">(overdue)</span>
          <template v-if="reminder.repeat">
            <Repeat :size="11" class="ml-0.5" aria-hidden="true" />
            <span class="truncate">{{ reminder.repeat }}</span>
          </template>
        </p>
        <p
          v-if="step"
          class="mt-0.5 flex min-w-0 items-center gap-1 text-[12px]"
          :class="step.overdue ? 'font-medium text-danger' : 'text-muted'"
          data-step-reminder-row
        >
          <ListTodo :size="12" class="shrink-0" aria-hidden="true" />
          <span class="truncate">{{ step.text }}</span>
          <span class="shrink-0">· {{ step.label }}</span>
          <span v-if="step.overdue" class="sr-only">(overdue)</span>
        </p>
        <p v-if="inTrash" class="mt-0.5 text-[12px] text-muted">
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
        <button
          v-if="share"
          type="button"
          class="flex size-6 items-center justify-center rounded-full text-accent hover:bg-accent-soft"
          :aria-label="`Shared by link (${share.canEdit ? 'can edit' : 'view only'}). Show the link`"
          :title="
            share.canEdit
              ? 'Shared by link: can edit. Click to see the link'
              : 'Shared by link: view only. Click to see the link'
          "
          data-shared
          data-no-drag
          @click.stop="ui.shareFor = item.id"
        >
          <Link2 :size="14" />
        </button>
        <Sun
          v-if="plannedToday"
          :size="14"
          class="text-(--c-blue)"
          aria-label="In Today"
          role="img"
        />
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
