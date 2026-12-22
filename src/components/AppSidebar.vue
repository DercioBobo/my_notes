<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  CalendarClock,
  CalendarDays,
  Sun,
  SquareCheck,
  CircleCheck,
  Ellipsis,
  Inbox,
  Layers,
  List,
  Palette,
  PanelLeftClose,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  StickyNote,
  Trash2,
} from '@lucide/vue'
import ListDialog from './ListDialog.vue'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { useMenuStore } from '@/stores/menu'
import { useSyncStore } from '@/stores/sync'
import { INBOX_ID, type ListRecord, type Scope, type ViewId } from '@/db/types'
import { deleteList, reorderLists } from '@/db/repo'
import { scopeFromRoute, scopeRoute, sameScope } from '@/lib/routes'
import { modKey } from '@/lib/platform'
import { listColorVar } from '@/composables/useItemActions'
import { useSortable } from '@/composables/useSortable'

const data = useDataStore()
const ui = useUiStore()
const settings = useSettingsStore()
const menu = useMenuStore()
const sync = useSyncStore()
const route = useRoute()
const router = useRouter()

const current = computed<Scope | null>(() =>
  route.name === 'list' || route.name === 'view' ? scopeFromRoute(route) : null,
)
const isCurrent = (s: Scope) => !!current.value && sameScope(current.value, s)

const views: { id: ViewId; label: string; icon: typeof Layers; color: string }[] = [
  // Two per row: Today | Scheduled, All | Pinned, Tasks | Notes, Completed | Trash.
  { id: 'today', label: 'Today', icon: Sun, color: 'var(--c-blue)' },
  { id: 'scheduled', label: 'Scheduled', icon: CalendarClock, color: 'var(--c-red)' },
  { id: 'all', label: 'All', icon: Layers, color: 'var(--c-gray)' },
  { id: 'pinned', label: 'Pinned', icon: Pin, color: 'var(--c-orange)' },
  { id: 'tasks', label: 'Tasks', icon: SquareCheck, color: 'var(--c-purple)' },
  { id: 'notes', label: 'Notes', icon: StickyNote, color: 'var(--c-yellow)' },
  { id: 'completed', label: 'Completed', icon: CircleCheck, color: 'var(--c-green)' },
  { id: 'trash', label: 'Trash', icon: Trash2, color: 'var(--c-gray)' },
]

function viewCount(id: ViewId) {
  return data.counts[id]
}

function openCalendar() {
  router.push({ name: 'calendar' })
  ui.sidebarOpen = false
}

function go(scope: Scope) {
  router.push(scopeRoute(scope))
  ui.sidebarOpen = false
}

// ------------------------------------------------------------ list dialog
const dialogOpen = ref(false)
const editing = ref<ListRecord | null>(null)

function newList() {
  editing.value = null
  dialogOpen.value = true
}

function editList(list: ListRecord) {
  editing.value = list
  dialogOpen.value = true
}

function onSaved(id: string) {
  if (!editing.value) go({ kind: 'list', id })
}

async function removeList(list: ListRecord) {
  const n = data.counts.perList.get(list.id) ?? 0
  const msg = n
    ? `Delete "${list.name}"? Its ${n} open item${n === 1 ? '' : 's'} will move to the Inbox.`
    : `Delete "${list.name}"?`
  if (!window.confirm(msg)) return
  if (current.value && sameScope(current.value, { kind: 'list', id: list.id })) {
    await router.replace(scopeRoute({ kind: 'list', id: INBOX_ID }))
  }
  await deleteList(list.id)
  ui.toast(`Deleted "${list.name}"`)
}

function listMenu(e: MouseEvent, list: ListRecord, fromButton = false) {
  const entries = [
    { label: 'Rename', icon: Pencil, run: () => editList(list) },
    { label: 'Change colour', icon: Palette, run: () => editList(list) },
    { label: 'Delete list', icon: Trash2, danger: true, run: () => removeList(list) },
  ]
  if (fromButton) menu.openAt(e.currentTarget as HTMLElement, entries)
  else menu.open({ x: e.clientX, y: e.clientY, entries })
}

// ------------------------------------------------------------ reorder lists
const listEl = ref<HTMLElement | null>(null)
useSortable(
  listEl,
  (oldIndex, newIndex) => {
    const ids = data.lists.map((l) => l.id)
    const [moved] = ids.splice(oldIndex, 1)
    if (moved) ids.splice(newIndex, 0, moved)
    reorderLists(ids)
  },
  ref(true),
)

const syncDot = computed(
  () =>
    ({
      local: 'bg-faint',
      offline: 'bg-(--c-orange)',
      signedout: 'bg-(--c-orange)',
      syncing: 'bg-accent animate-pulse',
      error: 'bg-danger',
      pending: 'bg-accent',
      synced: 'bg-(--c-green)',
    })[sync.status],
)
</script>

<template>
  <nav class="flex h-full flex-col" aria-label="Lists">
    <div class="flex items-center gap-1 px-3 pt-3 pb-2">
      <button
        type="button"
        class="flex h-9 flex-1 items-center gap-2 rounded-xl bg-fill px-3 text-[14px] text-muted transition-colors hover:text-ink"
        @click="ui.searchOpen = true"
      >
        <Search :size="15" />
        <span class="flex-1 text-left">Search</span>
        <span class="kbd">{{ modKey }} K</span>
      </button>
      <RouterLink
        to="/settings"
        class="icon-btn"
        aria-label="Settings"
        title="Settings"
        @click="ui.sidebarOpen = false"
      >
        <Settings :size="18" />
      </RouterLink>
      <button
        type="button"
        class="icon-btn -ml-1 hidden md:inline-flex"
        aria-label="Hide sidebar"
        :title="`Hide sidebar (${modKey}+\\)`"
        @click="settings.sidebarHidden = true"
      >
        <PanelLeftClose :size="18" />
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      <!-- Smart views as cards, like Reminders -->
      <div class="grid grid-cols-2 gap-2 py-2">
        <button
          v-for="v in views"
          :key="v.id"
          type="button"
          class="flex flex-col gap-2 rounded-2xl p-3 text-left transition-colors"
          :class="[
            isCurrent({ kind: 'view', id: v.id })
              ? 'bg-accent text-on-accent'
              : 'bg-surface/70 text-ink hover:bg-surface dark:bg-white/5 dark:hover:bg-white/10',
          ]"
          :aria-current="isCurrent({ kind: 'view', id: v.id }) ? 'page' : undefined"
          @click="go({ kind: 'view', id: v.id })"
        >
          <div class="flex items-center justify-between">
            <span
              class="flex size-7 items-center justify-center rounded-full"
              :style="{
                background: isCurrent({ kind: 'view', id: v.id })
                  ? 'rgb(255 255 255 / .25)'
                  : v.color,
              }"
            >
              <component :is="v.icon" :size="15" class="text-white" />
            </span>
            <span class="text-[20px] leading-none font-bold tabular-nums">{{
              viewCount(v.id)
            }}</span>
          </div>
          <span
            class="text-[13px] font-semibold"
            :class="isCurrent({ kind: 'view', id: v.id }) ? '' : 'text-muted'"
            >{{ v.label }}</span
          >
        </button>
      </div>

      <button
        type="button"
        class="flex w-full items-center gap-2.5 rounded-2xl p-3 text-left transition-colors"
        :class="
          route.name === 'calendar'
            ? 'bg-accent text-on-accent'
            : 'bg-surface/70 text-ink hover:bg-surface dark:bg-white/5 dark:hover:bg-white/10'
        "
        :aria-current="route.name === 'calendar' ? 'page' : undefined"
        data-calendar-link
        @click="openCalendar"
      >
        <span
          class="flex size-7 items-center justify-center rounded-full"
          :style="{
            background: route.name === 'calendar' ? 'rgb(255 255 255 / .25)' : 'var(--c-teal)',
          }"
        >
          <CalendarDays :size="15" class="text-white" />
        </span>
        <span class="flex-1 text-[13px] font-semibold">Calendar</span>
      </button>

      <div class="mt-4 mb-1 flex items-center justify-between">
        <h2 class="section-label">My Lists</h2>
        <button
          type="button"
          class="icon-btn size-7 text-accent"
          aria-label="New list"
          title="New list"
          @click="newList"
        >
          <Plus :size="17" />
        </button>
      </div>

      <!-- Inbox is always first and cannot be moved or deleted -->
      <button
        type="button"
        class="list-row"
        :class="{ 'is-current': isCurrent({ kind: 'list', id: INBOX_ID }) }"
        :aria-current="isCurrent({ kind: 'list', id: INBOX_ID }) ? 'page' : undefined"
        @click="go({ kind: 'list', id: INBOX_ID })"
      >
        <span class="list-icon bg-accent"><Inbox :size="14" /></span>
        <span class="flex-1 truncate">Inbox</span>
        <span class="count">{{ data.counts.perList.get(INBOX_ID) || '' }}</span>
      </button>

      <ul ref="listEl">
        <li
          v-for="list in data.lists"
          :key="list.id"
          class="group/list relative"
          @contextmenu.prevent="listMenu($event, list)"
        >
          <button
            type="button"
            class="list-row"
            :class="{ 'is-current': isCurrent({ kind: 'list', id: list.id }) }"
            :aria-current="isCurrent({ kind: 'list', id: list.id }) ? 'page' : undefined"
            @click="go({ kind: 'list', id: list.id })"
            @dblclick="editList(list)"
          >
            <span class="list-icon" :style="{ background: listColorVar(list.color) }"
              ><List :size="14"
            /></span>
            <span class="flex-1 truncate">{{ list.name }}</span>
            <span class="count [@media(hover:hover)]:group-hover/list:opacity-0">{{
              data.counts.perList.get(list.id) || ''
            }}</span>
          </button>
          <button
            type="button"
            class="icon-btn absolute top-1/2 right-1 size-7 -translate-y-1/2 opacity-0 group-hover/list:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden"
            :aria-label="`Options for ${list.name}`"
            data-no-drag
            @click.stop="listMenu($event, list, true)"
          >
            <Ellipsis :size="16" />
          </button>
        </li>
      </ul>

      <button
        v-if="!data.lists.length"
        type="button"
        class="mt-1 w-full rounded-xl px-3 py-2 text-left text-[13px] text-muted hover:bg-fill"
        @click="newList"
      >
        Tip: type <span class="font-semibold text-ink">#movies</span> in the capture bar to create a
        list.
      </button>
    </div>

    <div class="flex items-center gap-2 border-t border-line px-5 py-3 text-[12px] text-muted">
      <span class="size-2 rounded-full" :class="syncDot" aria-hidden="true" />
      <RouterLink to="/settings" class="hover:text-ink" @click="ui.sidebarOpen = false">{{
        sync.label
      }}</RouterLink>
    </div>

    <ListDialog :open="dialogOpen" :list="editing" @close="dialogOpen = false" @saved="onSaved" />
  </nav>
</template>

<style scoped>
@reference '../assets/main.css';

.list-row {
  @apply flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[15px] text-ink transition-colors hover:bg-fill;
}
.list-row.is-current {
  @apply bg-accent-soft font-medium;
}
.list-icon {
  @apply flex size-7 shrink-0 items-center justify-center rounded-full text-white;
}
.count {
  @apply min-w-6 pr-1 text-right text-[14px] text-muted tabular-nums transition-opacity;
}
</style>
