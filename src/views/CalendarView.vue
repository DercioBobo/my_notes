<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Menu,
  PanelLeftOpen,
  Plus,
  Repeat,
  StickyNote,
} from '@lucide/vue'
import CaptureBar from '@/components/CaptureBar.vue'
import AddSheet from '@/components/AddSheet.vue'
import ItemEditor from '@/components/ItemEditor.vue'
import PaneResizer from '@/components/PaneResizer.vue'
import RoundCheck from '@/components/RoundCheck.vue'
import { INBOX_ID, type ItemRecord } from '@/db/types'
import { setReminder, updateItem, type CaptureResult } from '@/db/repo'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { TABS_QUERY, listColorVar, useItemActions } from '@/composables/useItemActions'
import { holdKeyboard } from '@/composables/useNewItem'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useNow } from '@/composables/useNow'
import { isTyping, modKey } from '@/lib/platform'
import { useMenuStore } from '@/stores/menu'
import { dayKey } from '@/lib/today'
import {
  addDays,
  addMonths,
  calendarEntries,
  fromDayKey,
  monthDays,
  moveStep,
  onDay,
  startOfDay,
  weekDays,
  type CalEntry,
} from '@/lib/calendar'

/**
 * Calendar: what is on each day (reminders, the later times of repeating ones, reminders on
 * checklist lines, items added to a day). Month or week; the chosen day's items are listed
 * beside the grid (computer) or under it (phone). The day and the mode are in the address
 * (?d=2026-12-28&m=week), an open item in the path (/calendar/<id>).
 */
const route = useRoute()
const router = useRouter()
const data = useDataStore()
const ui = useUiStore()
const settings = useSettingsStore()
const actions = useItemActions()
const menu = useMenuStore()
const now = useNow()
const wide = useMediaQuery(TABS_QUERY)
const phone = useMediaQuery('(max-width: 767.98px)')

// ------------------------------------------------------------ the chosen day, month or week
const day = computed(() => {
  const d = typeof route.query.d === 'string' ? fromDayKey(route.query.d) : null
  return d ?? startOfDay(now.value)
})
const mode = computed<'month' | 'week'>(() =>
  route.query.m === 'week' || route.query.m === 'month'
    ? route.query.m
    : phone.value
      ? 'week'
      : 'month',
)
const itemId = computed(() =>
  typeof route.params.itemId === 'string' ? route.params.itemId : null,
)

function go(next: { day?: number; mode?: 'month' | 'week'; item?: string | null }) {
  const query = {
    d: dayKey(next.day ?? day.value),
    m: next.mode ?? mode.value,
  }
  const id = next.item === undefined ? itemId.value : next.item
  const to = { name: 'calendar', params: id ? { itemId: id } : {}, query }
  // Opening an item is a step back can undo; moving around the calendar is not.
  if (next.item !== undefined && next.item !== null) router.push(to)
  else router.replace(to)
}
const step = (n: number) =>
  go({ day: mode.value === 'month' ? addMonths(day.value, n) : addDays(day.value, 7 * n) })

const days = computed(() => (mode.value === 'month' ? monthDays(day.value) : weekDays(day.value)))
const month = computed(() => new Date(day.value).getMonth())
const entries = computed(() =>
  calendarEntries(data.items, days.value[0]!, addDays(days.value.at(-1)!, 1)),
)
const of = (d: number) => entries.value.get(dayKey(d)) ?? []
const chosen = computed(() => of(day.value))

const title = computed(() => {
  if (mode.value === 'month') {
    // Phones: "Dec 2026" (the header has little room).
    return new Intl.DateTimeFormat(undefined, {
      month: phone.value ? 'short' : 'long',
      year: 'numeric',
    }).format(day.value)
  }
  const [a, b] = [days.value[0]!, days.value[6]!]
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).formatRange(a, b)
})
const weekdayNames = computed(() =>
  weekDays(now.value).map((d) =>
    new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d),
  ),
)
const longDay = (d: number) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).format(d)
const shortDay = (d: number) =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(d)
const time = (at: number) =>
  new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(at)
const isToday = (d: number) => dayKey(d) === dayKey(now.value)

// ------------------------------------------------------------ an entry
function colorOf(item: ItemRecord): string {
  const list = data.listById.get(data.effectiveListId(item))
  return list ? listColorVar(list.color) : 'var(--accent)'
}
const listName = (item: ItemRecord) => data.listName(data.effectiveListId(item))
const late = (e: CalEntry) =>
  !e.done && e.kind !== 'repeat' && e.kind !== 'planned' && e.at <= now.value
function detail(e: CalEntry): string {
  const when = e.kind === 'planned' ? 'Any time' : time(e.at)
  if (e.kind === 'step') return `${when} · in ${e.item.title || 'Untitled'}`
  return `${when} · ${listName(e.item)}${e.kind === 'repeat' ? ' · repeats' : ''}`
}

function openEntry(e: CalEntry) {
  ui.selectedId = e.item.id
  go({ day: startOfDay(e.at), item: e.item.id })
}

// ------------------------------------------------------------ moving to another day (computer)
const DRAG = 'text/x-my-notes-entry'
function onDragStart(e: CalEntry, ev: DragEvent) {
  if (!e.movable || !ev.dataTransfer) return
  ev.dataTransfer.setData(DRAG, e.key)
  ev.dataTransfer.effectAllowed = 'move'
}
function onDragOver(ev: DragEvent) {
  if (ev.dataTransfer?.types.includes(DRAG)) {
    ev.preventDefault()
    ev.dataTransfer.dropEffect = 'move'
  }
}
async function onDrop(target: number, ev: DragEvent) {
  const key = ev.dataTransfer?.getData(DRAG)
  const e = [...entries.value.values()].flat().find((x) => x.key === key)
  if (!e || !e.movable || dayKey(e.at) === dayKey(target)) return
  ev.preventDefault()
  const to = onDay(e.at, target)
  const item = e.item
  if (e.kind === 'step' && e.stepId) {
    const before = item.body
    await updateItem(item.id, { body: moveStep(item.body, e.stepId, to) as ItemRecord['body'] })
    ui.toast(`Moved “${e.text}” to ${shortDay(to)}`, {
      label: 'Undo',
      run: () => updateItem(item.id, { body: before }),
    })
  } else {
    const before = e.at
    await setReminder(item.id, to)
    ui.toast(`Moved “${e.text}” to ${shortDay(to)}`, {
      label: 'Undo',
      run: () => setReminder(item.id, before),
    })
  }
  go({ day: target })
}

// ------------------------------------------------------------ adding on the chosen day
/** 9:00 on the chosen day; today after 9:00, the next whole hour. */
const defaultAt = computed(() => {
  const at = new Date(day.value)
  at.setHours(9, 0, 0, 0)
  if (at.getTime() > now.value) return at.getTime()
  const next = new Date(now.value)
  next.setHours(next.getHours() + 1, 0, 0, 0)
  return isToday(day.value) ? next.getTime() : at.getTime()
})
const addHint = computed(
  () =>
    `New task on ${isToday(day.value) ? 'today' : shortDay(day.value)}, ${time(defaultAt.value)}`,
)
function onSaved(result: CaptureResult) {
  ui.selectedId = result.item.id
  // A note opens to write more, as everywhere else.
  if (settings.openAfterCapture && result.item.kind === 'note') go({ item: result.item.id })
}
function openSheet() {
  holdKeyboard()
  ui.addSheetOpen = true
}

// ------------------------------------------------------------ the open item
const openItem = computed(() => (itemId.value ? (data.itemById.get(itemId.value) ?? null) : null))
watch(
  [() => data.ready, itemId, openItem],
  () => {
    if (data.ready && itemId.value && !openItem.value) go({ item: null })
  },
  { immediate: true },
)
const closeEditor = () => go({ item: null })

// Esc closes the open item (as in the lists), unless typing or a dialog or menu is open.
function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !itemId.value || e.defaultPrevented) return
  if (ui.openModals > 0 || menu.current || isTyping(e.target)) return
  closeEditor()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="flex h-full min-w-0">
    <section class="relative flex min-w-0 flex-1 flex-col bg-surface" aria-label="Calendar">
      <header
        class="flex flex-wrap items-center gap-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] md:flex-nowrap md:gap-2 md:px-8 md:pt-7"
      >
        <button
          type="button"
          class="icon-btn -ml-2 md:hidden"
          aria-label="Show lists"
          @click="ui.sidebarOpen = true"
        >
          <Menu :size="20" />
        </button>
        <button
          v-if="settings.sidebarHidden"
          type="button"
          class="icon-btn -ml-2 hidden md:inline-flex"
          aria-label="Show sidebar"
          :title="`Show sidebar (${modKey}+\\)`"
          @click="settings.sidebarHidden = false"
        >
          <PanelLeftOpen :size="20" />
        </button>
        <h1
          class="min-w-0 flex-1 truncate text-[24px] font-bold tracking-tight text-(--c-red) md:text-[32px]"
          data-calendar-title
        >
          {{ title }}
        </h1>
        <!-- Phones: on a row of their own under the title. -->
        <div class="flex items-center gap-1 max-md:-mx-2 max-md:w-full md:gap-2">
          <button
            type="button"
            class="icon-btn"
            :aria-label="mode === 'month' ? 'Previous month' : 'Previous week'"
            @click="step(-1)"
          >
            <ChevronLeft :size="20" />
          </button>
          <button
            type="button"
            class="h-8 rounded-full px-3 text-[14px] font-medium text-accent hover:bg-accent-soft"
            @click="go({ day: startOfDay(now) })"
          >
            Today
          </button>
          <button
            type="button"
            class="icon-btn"
            :aria-label="mode === 'month' ? 'Next month' : 'Next week'"
            @click="step(1)"
          >
            <ChevronRight :size="20" />
          </button>
          <div
            class="ml-auto flex rounded-full bg-fill p-0.5 text-[13px] font-medium md:ml-1"
            role="group"
            aria-label="Show"
          >
            <button
              v-for="m in ['month', 'week'] as const"
              :key="m"
              type="button"
              class="h-7 rounded-full px-2.5 capitalize transition-colors"
              :class="mode === m ? 'bg-raised text-ink shadow-sm' : 'text-muted'"
              :aria-pressed="mode === m"
              @click="go({ mode: m })"
            >
              {{ m }}
            </button>
          </div>
        </div>
      </header>

      <div class="relative z-20 hidden px-3 pt-3 pb-1 md:block md:px-7">
        <CaptureBar
          :key="dayKey(day)"
          :default-list-id="INBOX_ID"
          :default-remind-at="defaultAt"
          :hint="addHint"
          @saved="onSaved"
        />
      </div>

      <div class="flex min-h-0 flex-1 flex-col md:flex-row">
        <!-- The days -->
        <div class="shrink-0 px-2 pt-2 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6 md:pb-6">
          <div
            role="grid"
            :aria-label="title"
            class="grid grid-cols-7 overflow-hidden rounded-2xl border border-line"
          >
            <div role="row" class="contents">
              <div
                v-for="(name, i) in weekdayNames"
                :key="i"
                role="columnheader"
                class="border-b border-line bg-fill/50 py-1.5 text-center text-[11px] font-semibold tracking-wide text-muted uppercase"
              >
                {{ name }}
              </div>
            </div>
            <div
              v-for="d in days"
              :key="d"
              role="gridcell"
              :aria-selected="dayKey(d) === dayKey(day)"
              class="relative border-b border-l border-line p-1 first:border-l-0 [&:nth-child(7n+8)]:border-l-0"
              :class="[
                mode === 'month' ? 'min-h-12 md:min-h-28' : 'min-h-14 md:min-h-[60vh]',
                mode === 'month' && new Date(d).getMonth() !== month ? 'bg-fill/40' : '',
                dayKey(d) === dayKey(day) ? 'bg-accent-soft/60' : '',
              ]"
              :data-day="dayKey(d)"
              @dragover="onDragOver"
              @drop="onDrop(d, $event)"
            >
              <button
                type="button"
                class="flex w-full flex-col items-center gap-1 rounded-lg py-0.5 md:items-start md:px-1"
                :aria-label="`${longDay(d)}${of(d).length ? `, ${of(d).length} item${of(d).length === 1 ? '' : 's'}` : ''}`"
                :aria-pressed="dayKey(d) === dayKey(day)"
                data-day-button
                @click="go({ day: d })"
              >
                <span
                  class="flex size-7 items-center justify-center rounded-full text-[13px] tabular-nums"
                  :class="[
                    isToday(d) ? 'bg-(--c-red) font-semibold text-white' : '',
                    !isToday(d) && mode === 'month' && new Date(d).getMonth() !== month
                      ? 'text-faint'
                      : '',
                  ]"
                  >{{ new Date(d).getDate() }}</span
                >
                <!-- Phones: dots -->
                <span class="flex h-1.5 gap-0.5 md:hidden" aria-hidden="true">
                  <span
                    v-for="e in of(d).slice(0, 3)"
                    :key="e.key"
                    class="size-1.5 rounded-full"
                    :style="{ background: e.done ? 'var(--line)' : colorOf(e.item) }"
                  />
                </span>
              </button>
              <!-- Computers: the items (a few in a month, all in a week) -->
              <ul class="hidden space-y-px md:block">
                <li v-for="e in mode === 'month' ? of(d).slice(0, 3) : of(d)" :key="e.key">
                  <button
                    type="button"
                    class="flex w-full min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left text-[12px] hover:bg-fill"
                    :class="[e.movable ? 'cursor-grab' : '', late(e) ? 'text-danger' : 'text-ink']"
                    :draggable="e.movable"
                    :title="`${e.text} · ${detail(e)}`"
                    data-cal-chip
                    @dragstart="onDragStart(e, $event)"
                    @click="openEntry(e)"
                  >
                    <span
                      class="size-1.5 shrink-0 rounded-full"
                      :style="{ background: colorOf(e.item) }"
                    />
                    <!-- A month has room for the title only (the time is in the tooltip and the
                         day's list); a week shows the time above it. -->
                    <span class="flex min-w-0 flex-col">
                      <span
                        v-if="mode === 'week' && e.kind !== 'planned'"
                        class="text-[11px] text-muted tabular-nums"
                        >{{ time(e.at) }}</span
                      >
                      <span class="truncate" :class="e.done ? 'text-muted line-through' : ''">{{
                        e.text
                      }}</span>
                    </span>
                  </button>
                </li>
                <li v-if="mode === 'month' && of(d).length > 3">
                  <button
                    type="button"
                    class="px-1.5 text-[12px] font-medium text-muted hover:text-ink"
                    @click="go({ day: d })"
                  >
                    {{ of(d).length - 3 }} more
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <!-- The chosen day -->
        <section
          v-if="!(openItem && wide)"
          class="min-h-0 flex-1 overflow-y-auto px-2 pt-3 pb-28 md:w-80 md:flex-none md:border-l md:border-line md:px-4 md:pt-2"
          :aria-label="longDay(day)"
          data-day-list
        >
          <h2
            class="px-2 pb-1 text-[15px] font-semibold"
            :class="isToday(day) ? 'text-(--c-red)' : ''"
          >
            {{ isToday(day) ? 'Today' : longDay(day) }}
          </h2>
          <ul v-if="chosen.length" class="space-y-px">
            <li
              v-for="e in chosen"
              :key="e.key"
              class="flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-fill"
              data-cal-entry
            >
              <RoundCheck
                v-if="(e.kind === 'reminder' || e.kind === 'planned') && e.item.kind === 'task'"
                :checked="e.item.completed"
                :color="colorOf(e.item)"
                :label="`Done: ${e.text}`"
                @toggle="actions.toggleComplete(e.item)"
              />
              <span
                v-else
                class="flex size-7 shrink-0 items-center justify-center text-muted"
                aria-hidden="true"
              >
                <ListTodo v-if="e.kind === 'step'" :size="17" />
                <Repeat v-else-if="e.kind === 'repeat'" :size="16" />
                <StickyNote v-else :size="16" />
              </span>
              <button type="button" class="min-w-0 flex-1 text-left" @click="openEntry(e)">
                <span
                  class="block truncate text-[15px]"
                  :class="e.done ? 'text-muted line-through' : ''"
                  >{{ e.text }}</span
                >
                <span
                  class="block truncate text-[12px]"
                  :class="late(e) ? 'font-medium text-danger' : 'text-muted'"
                  >{{ detail(e) }}</span
                >
              </button>
              <span
                class="size-2 shrink-0 rounded-full"
                :style="{ background: colorOf(e.item) }"
                aria-hidden="true"
              />
            </li>
          </ul>
          <p v-else class="px-2 py-6 text-center text-[14px] text-muted">
            Nothing on this day.
            <span class="block text-[13px]">
              <template v-if="phone">Tap + to add something.</template>
              <template v-else>Type above to add something.</template>
            </span>
          </p>
        </section>
      </div>

      <AddSheet
        v-if="ui.addSheetOpen"
        :default-list-id="INBOX_ID"
        :in-today="false"
        :default-remind-at="defaultAt"
        :hint="addHint"
        @saved="onSaved"
        @close="ui.addSheetOpen = false"
      />
      <button
        type="button"
        class="absolute right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-black/20 transition-[filter,scale] duration-150 hover:brightness-110 active:scale-95 md:hidden"
        :aria-label="`New item on ${longDay(day)}`"
        data-new-item
        @click="openSheet"
      >
        <Plus :size="26" />
      </button>
    </section>

    <Transition name="editor">
      <aside
        v-if="openItem"
        class="fixed inset-0 z-40 flex flex-col bg-surface md:left-auto md:w-[480px] md:border-l md:border-line md:shadow-2xl lg:relative lg:inset-auto lg:z-auto lg:w-[min(46%,620px)] lg:shrink-0 lg:shadow-none"
        :style="
          wide && settings.editorWidth !== null
            ? { width: `clamp(360px, ${settings.editorWidth}%, calc(100% - 320px))` }
            : undefined
        "
        aria-label="Editor"
      >
        <PaneResizer v-if="wide" v-model="settings.editorWidth" />
        <ItemEditor :key="openItem.id" class="flex-1" :item="openItem" @close="closeEditor" />
      </aside>
    </Transition>
  </div>
</template>
