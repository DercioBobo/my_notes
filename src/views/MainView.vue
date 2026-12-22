<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowUpDown,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  Ellipsis,
  Inbox,
  Layers,
  List,
  ListChecks,
  Menu,
  Palette,
  PanelLeftOpen,
  Pencil,
  Pin,
  Plus,
  Search,
  SquareCheck,
  StickyNote,
  Sun,
  Trash2,
} from '@lucide/vue'
import CaptureBar from '@/components/CaptureBar.vue'
import AddSheet from '@/components/AddSheet.vue'
import ItemRow from '@/components/ItemRow.vue'
import ItemEditor from '@/components/ItemEditor.vue'
import PaneResizer from '@/components/PaneResizer.vue'
import EditorTabs from '@/components/EditorTabs.vue'
import ShareDialog from '@/components/ShareDialog.vue'
import EmptyState from '@/components/EmptyState.vue'
import ListDialog from '@/components/ListDialog.vue'
import BulkBar from '@/components/BulkBar.vue'
import { useBulkActions } from '@/composables/useBulkActions'
import { INBOX_ID, type ItemRecord } from '@/db/types'
import { deleteList, emptyTrash, reorderItem, type CaptureResult } from '@/db/repo'
import { VIEW_TITLES, useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { useTabsStore } from '@/stores/tabs'
import { useMenuStore } from '@/stores/menu'
import { itemIdFromRoute, scopeFromRoute, scopeRoute } from '@/lib/routes'
import { isTyping, modKey } from '@/lib/platform'
import { TABS_QUERY, listColorVar, useItemActions } from '@/composables/useItemActions'
import { useNewItem } from '@/composables/useNewItem'
import { supabaseConfigured } from '@/sync/supabase'
import { neighbours, useSortable } from '@/composables/useSortable'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useNow } from '@/composables/useNow'
import { SORT_CHOICES } from '@/lib/sortItems'
import { suggestionReason, todaySuggestions } from '@/lib/today'
import { setPlannedToday } from '@/db/repo'

const route = useRoute()
const router = useRouter()
const data = useDataStore()
const ui = useUiStore()
const menu = useMenuStore()
const actions = useItemActions()
const bulk = useBulkActions()
const settings = useSettingsStore()
const tabs = useTabsStore()
const { createAndOpen, openCreated } = useNewItem()
const wide = useMediaQuery(TABS_QUERY)

const scope = computed(() => scopeFromRoute(route))
const itemId = computed(() => itemIdFromRoute(route))
const list = computed(() =>
  scope.value.kind === 'list' ? (data.listById.get(scope.value.id) ?? null) : null,
)

const title = computed(() => {
  const s = scope.value
  if (s.kind === 'view') return VIEW_TITLES[s.id]
  return s.id === INBOX_ID ? 'Inbox' : (list.value?.name ?? '')
})

const color = computed(() => {
  const s = scope.value
  if (s.kind === 'list') return list.value ? listColorVar(list.value.color) : 'var(--accent)'
  return {
    today: 'var(--c-blue)',
    all: 'var(--ink)',
    scheduled: 'var(--c-red)',
    pinned: 'var(--c-orange)',
    tasks: 'var(--c-purple)',
    notes: 'var(--c-yellow)',
    completed: 'var(--c-green)',
    trash: 'var(--muted)',
  }[s.id]
})

const now = useNow()
const groups = computed(() => data.itemsFor(scope.value, now.value, settings.sortBy))
/** Views with their own fixed order (by time) have no sort choice. */
const canSort = computed(
  () => scope.value.kind === 'list' || ['all', 'pinned', 'tasks', 'notes'].includes(scope.value.id),
)
function openSortMenu(e: MouseEvent) {
  menu.openAt(
    e.currentTarget as HTMLElement,
    SORT_CHOICES.map((c) => ({
      label: c.label,
      checked: settings.sortBy === c.id,
      run: () => (settings.sortBy = c.id),
    })),
  )
}
const isToday = computed(() => scope.value.kind === 'view' && scope.value.id === 'today')

// ------------------------------------------------------------ Today: plan your day
const suggestions = computed(() => (isToday.value ? todaySuggestions(data.items, now.value) : []))
const showSuggestions = ref(true)
async function addToToday(item: ItemRecord) {
  await setPlannedToday(item.id, true)
  ui.toast('Added to Today', { label: 'Undo', run: () => setPlannedToday(item.id, false) })
}
const showCompleted = ref(false)
const canCapture = computed(
  () => !(scope.value.kind === 'view' && ['completed', 'trash'].includes(scope.value.id)),
)
const defaultListId = computed(() => (scope.value.kind === 'list' ? scope.value.id : INBOX_ID))
const showListBadge = computed(() => scope.value.kind === 'view')
/** The Notes view only makes notes, the Tasks view only tasks. */
const forceKind = computed(() => {
  const s = scope.value
  if (s.kind !== 'view') return undefined
  return s.id === 'notes' ? ('note' as const) : s.id === 'tasks' ? ('task' as const) : undefined
})
const isTrash = computed(() => scope.value.kind === 'view' && scope.value.id === 'trash')

// A list that no longer exists (deleted here or on another device) -> back to the Inbox.
watch(
  [() => data.ready, scope, () => data.lists],
  () => {
    const s = scope.value
    if (data.ready && s.kind === 'list' && !data.listExists(s.id)) {
      router.replace(scopeRoute({ kind: 'list', id: INBOX_ID }))
    }
  },
  { immediate: true },
)

// ------------------------------------------------------------ editor
/** The open item was captured from the bar: closing it goes back there. */
let backToCapture = false
const openItem = computed(() => (itemId.value ? (data.itemById.get(itemId.value) ?? null) : null))

watch(
  [() => data.ready, itemId, openItem],
  () => {
    if (data.ready && itemId.value && !openItem.value) closeEditor()
  },
  { immediate: true },
)

function open(item: ItemRecord) {
  ui.selectedId = item.id
  router.push(scopeRoute(scope.value, item.id))
}

/** Closes the open item. With several tabs, the next tab takes its place. */
function closeEditor() {
  const next = itemId.value ? tabs.close(itemId.value) : null
  router.replace(scopeRoute(scope.value, wide.value ? next : null))
  // Captured from the bar: go back to it for the next one (not on phones: no surprise keyboard).
  if (!next && wide.value && backToCapture) ui.focusCapture()
  backToCapture = false
}

// ------------------------------------------------------------ tabs (computer only)
const showTabs = computed(() => wide.value && tabs.ids.length > 1)

// The URL decides which item is open; the tabs follow it. Going to another list (no item in the
// URL) keeps the tabs when there are several.
watch(
  itemId,
  (id) => {
    if (id) tabs.show(id)
    else if (showTabs.value && tabs.active) router.replace(scopeRoute(scope.value, tabs.active))
    else tabs.clear()
  },
  { immediate: true },
)
// Items deleted for ever, here or on another device.
watch(
  () => data.itemById,
  (m) => {
    if (data.ready) tabs.prune((id) => m.has(id))
  },
  { immediate: true },
)

function goToTab(id: string | undefined) {
  if (!id || id === itemId.value) return
  ui.selectedId = id
  router.push(scopeRoute(scope.value, id))
}

function closeTab(id: string) {
  if (id === itemId.value) closeEditor()
  else tabs.close(id)
}

function openInTab(item: ItemRecord) {
  if (wide.value) actions.openInNewTab(item)
  else open(item)
}

/** Alt+1–9, and Ctrl+Tab in the desktop app (browsers keep Ctrl+Tab for themselves). */
function tabKey(e: KeyboardEvent) {
  if (!showTabs.value || ui.openModals > 0) return
  const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
  if (digit && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault()
    goToTab(tabs.ids[Number(digit) - 1])
  } else if (e.key === 'Tab' && e.ctrlKey) {
    e.preventDefault()
    const n = tabs.ids.length
    const i = tabs.ids.indexOf(itemId.value ?? '')
    goToTab(tabs.ids[(i + (e.shiftKey ? -1 : 1) + n) % n])
  }
}

// ------------------------------------------------------------ capture
function onSaved(result: CaptureResult, stay: boolean) {
  // Notes open to write more; a task is usually just its title, so it is only saved.
  if (settings.openAfterCapture && !stay && result.item.kind === 'note') {
    backToCapture = true
    openCreated(result.item.id, scope.value, 'note')
  }
  ui.selectedId = result.item.id
  const s = scope.value
  const visibleHere =
    (s.kind === 'list' && s.id === result.listId) ||
    (s.kind === 'view' &&
      (s.id === 'all' ||
        s.id === 'today' ||
        (s.id === 'pinned' && result.item.pinned) ||
        (s.id === 'notes' && result.item.kind === 'note') ||
        (s.id === 'tasks' && result.item.kind === 'task') ||
        (s.id === 'scheduled' && result.item.remindAt !== null)))
  if (!visibleHere) {
    ui.toast(`Saved to ${result.listName}`, {
      label: 'Show',
      run: () => router.push(scopeRoute({ kind: 'list', id: result.listId })),
    })
  } else if (result.createdList) {
    ui.toast(`Created list "${result.listName}"`)
  }
}

// ------------------------------------------------------------ reorder
const sortEl = ref<HTMLElement | null>(null)
// No dragging while picking items.
const canReorder = computed(
  () =>
    scope.value.kind === 'list' &&
    settings.sortBy === 'manual' &&
    !ui.marked.length &&
    !ui.selectMode,
)
useSortable(
  sortEl,
  (oldIndex, newIndex) => {
    const { moved, before, after } = neighbours(
      groups.value.open,
      oldIndex,
      newIndex,
      (i) => i.sortOrder,
    )
    if (moved) reorderItem(moved.id, before, after)
  },
  canReorder,
)

// ------------------------------------------------------------ list menu
const dialogOpen = ref(false)

function openListMenu(e: MouseEvent) {
  const l = list.value
  if (!l) return
  menu.openAt(e.currentTarget as HTMLElement, [
    { label: 'Rename', icon: Pencil, run: () => (dialogOpen.value = true) },
    { label: 'Change colour', icon: Palette, run: () => (dialogOpen.value = true) },
    {
      label: 'Delete list',
      icon: Trash2,
      danger: true,
      run: async () => {
        const n = data.counts.perList.get(l.id) ?? 0
        const msg = n
          ? `Delete "${l.name}"? Its ${n} open item${n === 1 ? '' : 's'} will move to the Inbox.`
          : `Delete "${l.name}"?`
        if (!window.confirm(msg)) return
        await router.replace(scopeRoute({ kind: 'list', id: INBOX_ID }))
        await deleteList(l.id)
        ui.toast(`Deleted "${l.name}"`)
      },
    },
  ])
}

async function onEmptyTrash() {
  if (!window.confirm('Delete everything in the Trash forever? This cannot be undone.')) return
  const n = await emptyTrash()
  ui.toast(`Deleted ${n} item${n === 1 ? '' : 's'} forever`)
}

// ------------------------------------------------------------ empty states
const empty = computed(() => {
  const s = scope.value
  if (s.kind === 'list') {
    return s.id === INBOX_ID
      ? {
          icon: Inbox,
          title: 'Your inbox is clear',
          text: 'Type above and press Enter. Add #list to file it, ! to pin it, @tomorrow 9am for a reminder, or // to add a note.',
        }
      : {
          icon: List,
          title: `Nothing in ${title.value} yet`,
          text: 'Type above to add the first item.',
        }
  }
  return {
    today: {
      icon: Sun,
      title: 'Nothing for today',
      text: 'Items due today show up here. Add more from "Plan your day" below, or type above: what you add here is for today.',
    },
    all: { icon: Layers, title: 'Nothing here yet', text: 'Everything you capture shows up here.' },
    scheduled: {
      icon: CalendarClock,
      title: 'No reminders',
      text: 'Add @tomorrow 9am (or @fri, @20/12 18:00, @in 2h) to an item, or press R on a selected item.',
    },
    tasks: {
      icon: SquareCheck,
      title: 'No open tasks',
      text: 'Type above to add one. Ticked-off tasks are kept below and in Completed.',
    },
    notes: {
      icon: StickyNote,
      title: 'No notes yet',
      text: 'Notes have no checkbox. Type above to write one, or press T to turn a task into a note.',
    },
    pinned: {
      icon: Pin,
      title: 'No pinned items',
      text: 'End an item with ! to pin it, or press P on a selected item.',
    },
    completed: {
      icon: CircleCheck,
      title: 'Nothing completed yet',
      text: 'Ticked-off items are kept here.',
    },
    trash: {
      icon: Trash2,
      title: 'Trash is empty',
      text: 'Deleted items stay here for 30 days before they are removed for ever.',
    },
  }[s.id]
})

// ------------------------------------------------------------ keyboard navigation
const navItems = computed(() => [
  ...groups.value.open,
  ...(showCompleted.value ? groups.value.completed : []),
])

// ------------------------------------------------------------ picking several items
const selecting = computed(() => ui.marked.length > 0 || ui.selectMode)
const markedSet = computed(() => new Set(ui.marked))

function toggleMark(item: ItemRecord) {
  ui.marked = markedSet.value.has(item.id)
    ? ui.marked.filter((id) => id !== item.id)
    : [...ui.marked, item.id]
  ui.markAnchor = item.id
  ui.selectedId = item.id
}

/** Shift+click: picks everything between the last picked (or highlighted) item and this one. */
function markRange(item: ItemRecord) {
  const list = navItems.value
  const from = list.findIndex((x) => x.id === (ui.markAnchor ?? ui.selectedId))
  const to = list.findIndex((x) => x.id === item.id)
  if (from < 0 || to < 0) return toggleMark(item)
  const [a, b] = from < to ? [from, to] : [to, from]
  const add = list.slice(a, b + 1).map((x) => x.id)
  ui.marked = [...ui.marked, ...add.filter((id) => !markedSet.value.has(id))]
  ui.selectedId = item.id
}

function selectAll() {
  ui.marked = navItems.value.map((i) => i.id)
}

function onRowClick(item: ItemRecord, e: MouseEvent) {
  if (e.shiftKey) markRange(item)
  else if (e.ctrlKey || e.metaKey) toggleMark(item)
  else if (selecting.value) toggleMark(item)
  else open(item)
}

// Items that leave this view (moved, restored, deleted elsewhere) are no longer picked.
watch(groups, (g) => {
  if (!ui.marked.length) return
  const here = new Set([...g.open, ...g.completed].map((i) => i.id))
  const kept = ui.marked.filter((id) => here.has(id))
  if (kept.length !== ui.marked.length) ui.marked = kept
})

/** Runs a bar button (menus open anchored to it). */
function clickBar(name: string) {
  document.querySelector<HTMLElement>(`[data-bulk-bar] [data-bulk-${name}]`)?.click()
}

/** Keys while items are picked: they act on all of them. Returns true when handled. */
function bulkKey(e: KeyboardEvent): boolean {
  if (!ui.marked.length) return false
  const inTrash = isTrash.value
  switch (e.key) {
    case 'x':
    case ' ':
      if (inTrash) return false
      e.preventDefault()
      bulk.toggleDone()
      return true
    case 'p':
      if (!inTrash) bulk.togglePin()
      return true
    case 't':
      if (!inTrash) clickBar('kind')
      return true
    case 'm':
      if (!inTrash) clickBar('move')
      return true
    case 'r':
      if (!inTrash) clickBar('remind')
      return true
    case 'Delete':
    case 'Backspace':
      e.preventDefault()
      if (inTrash) bulk.purge()
      else bulk.trash()
      return true
    case 'Escape':
      ui.clearMarked()
      return true
  }
  return false
}
const selected = computed(() => navItems.value.find((i) => i.id === ui.selectedId) ?? null)

async function select(item: ItemRecord | undefined) {
  if (!item) return
  ui.selectedId = item.id
  await nextTick()
  document
    .querySelector(`[data-id="${item.id}"]`)
    ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
}

function step(delta: number) {
  const list = navItems.value
  if (!list.length) return
  const i = list.findIndex((x) => x.id === ui.selectedId)
  const next =
    i < 0 ? (delta > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, i + delta))
  select(list[next])
}

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || ui.openModals > 0 || menu.current) return
  if (isTyping(e.target)) return
  if (
    (e.ctrlKey || e.metaKey) &&
    !e.altKey &&
    e.key.toLowerCase() === 'a' &&
    navItems.value.length
  ) {
    e.preventDefault()
    selectAll()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  // Shift+↑/↓ picks items while moving.
  if (e.shiftKey && ['ArrowDown', 'ArrowUp', 'j', 'J', 'k', 'K'].includes(e.key)) {
    e.preventDefault()
    const cur = selected.value
    if (cur && !markedSet.value.has(cur.id)) ui.marked = [...ui.marked, cur.id]
    step(['ArrowDown', 'j', 'J'].includes(e.key) ? 1 : -1)
    const next = selected.value
    if (next && !markedSet.value.has(next.id)) ui.marked = [...ui.marked, next.id]
    return
  }
  // A focused button already handles Space / Enter itself.
  const onControl = (e.target as HTMLElement | null)?.closest?.('button, a, [role="checkbox"]')
  if (onControl && (e.key === ' ' || e.key === 'Enter')) return
  if (bulkKey(e)) return
  const item = selected.value
  switch (e.key) {
    case 'j':
    case 'ArrowDown':
      e.preventDefault()
      step(1)
      break
    case 'k':
    case 'ArrowUp':
      e.preventDefault()
      step(-1)
      break
    case 'Enter':
    case 'o':
      if (item) {
        e.preventDefault()
        if (e.shiftKey) openInTab(item)
        else open(item)
      }
      break
    case 'x':
    case ' ':
      if (item && !item.deletedAt && item.kind === 'task') {
        e.preventDefault()
        actions.toggleComplete(item)
      }
      break
    case 't':
      if (item && !item.deletedAt) actions.toggleKind(item)
      break
    case 'r':
      if (item && !item.deletedAt) {
        const el = document.querySelector<HTMLElement>(`[data-id="${item.id}"]`)
        if (el) menu.openAt(el, actions.reminderEntries(item))
      }
      break
    case 'p':
      if (item && !item.deletedAt) actions.togglePin(item)
      break
    case 'm':
      if (item && !item.deletedAt) {
        const el = document.querySelector<HTMLElement>(`[data-id="${item.id}"]`)
        if (el) menu.openAt(el, actions.moveEntries(item))
      }
      break
    case 'Delete':
    case 'Backspace':
      if (item) {
        e.preventDefault()
        const i = navItems.value.findIndex((x) => x.id === item.id)
        const next = navItems.value[i + 1] ?? navItems.value[i - 1]
        if (item.deletedAt) actions.purge(item)
        else actions.trash(item)
        ui.selectedId = next?.id ?? null
      }
      break
    case 'Escape':
      if (itemId.value) closeEditor()
      else ui.selectedId = null
      break
  }
}

function onSelectFirst() {
  select(navItems.value[0])
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('keydown', tabKey, true)
  window.addEventListener('mynotes:select-first', onSelectFirst)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('keydown', tabKey, true)
  window.removeEventListener('mynotes:select-first', onSelectFirst)
})

// New scope: reset the Completed section and the selection.
watch(
  () => route.path.split('/').slice(0, 3).join('/'),
  () => {
    showCompleted.value = scope.value.kind === 'view' && scope.value.id === 'completed'
    if (!itemId.value) ui.selectedId = null
    ui.clearMarked()
  },
)
onBeforeUnmount(() => ui.clearMarked())
</script>

<template>
  <div class="flex h-full min-w-0">
    <section class="relative flex min-w-0 flex-1 flex-col bg-surface" :aria-label="title">
      <header
        class="flex items-center gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] md:px-8 md:pt-7"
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
          class="min-w-0 flex-1 truncate text-[28px] font-bold tracking-tight md:text-[32px]"
          :style="{ color }"
        >
          {{ title }}
        </h1>
        <button
          type="button"
          class="icon-btn md:hidden"
          aria-label="Search"
          @click="ui.searchOpen = true"
        >
          <Search :size="20" />
        </button>
        <button
          v-if="canSort && groups.open.length > 1"
          type="button"
          class="icon-btn"
          :aria-label="`Sort: ${SORT_CHOICES.find((c) => c.id === settings.sortBy)?.label}`"
          :title="`Sort: ${SORT_CHOICES.find((c) => c.id === settings.sortBy)?.label}`"
          data-sort
          @click="openSortMenu"
        >
          <ArrowUpDown :size="19" />
        </button>
        <button
          v-if="groups.open.length || groups.completed.length"
          type="button"
          class="h-8 shrink-0 rounded-full px-3 text-[14px] font-medium text-accent hover:bg-accent-soft"
          :aria-pressed="selecting"
          title="Select several items (Ctrl+click, Shift+click, Ctrl+A)"
          data-select-toggle
          @click="selecting ? ui.clearMarked() : (ui.selectMode = true)"
        >
          <span class="flex items-center gap-1.5"
            ><ListChecks v-if="!selecting" :size="16" aria-hidden="true" />{{
              selecting ? 'Cancel' : 'Select'
            }}</span
          >
        </button>
        <button
          v-if="isTrash && groups.open.length"
          type="button"
          class="btn-danger h-8 px-3 text-[13px]"
          @click="onEmptyTrash"
        >
          Empty Trash
        </button>
        <button
          v-if="list"
          type="button"
          class="icon-btn"
          :aria-label="`Options for ${list.name}`"
          @click="openListMenu"
        >
          <Ellipsis :size="20" />
        </button>
      </header>

      <div v-if="canCapture" class="relative z-20 px-3 pt-3 pb-1 md:px-7">
        <CaptureBar
          :default-list-id="defaultListId"
          :force-kind="forceKind"
          :plan-today="isToday"
          @saved="onSaved"
        />
      </div>
      <p v-else-if="isTrash" class="px-4 pt-1 text-[13px] text-muted md:px-8">
        Items are deleted for ever after 30 days.
      </p>

      <div class="min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-28 md:px-6">
        <template v-if="data.ready">
          <ul ref="sortEl" class="relative space-y-px" :aria-label="`${title} items`">
            <ItemRow
              v-for="item in groups.open"
              :key="item.id"
              :item="item"
              :selected="ui.selectedId === item.id"
              :active="itemId === item.id"
              :show-list="showListBadge"
              :marked="markedSet.has(item.id)"
              :selecting="selecting"
              @open="(e) => onRowClick(item, e)"
              @open-tab="openInTab(item)"
              @mark="toggleMark(item)"
            />
          </ul>

          <EmptyState
            v-if="!groups.open.length && !groups.completed.length"
            :icon="empty.icon"
            :title="empty.title"
            :text="empty.text"
            :color="color === 'var(--ink)' ? undefined : color"
          />

          <section v-if="groups.completed.length" class="mt-4">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-semibold text-muted hover:text-ink"
              :aria-expanded="showCompleted"
              @click="showCompleted = !showCompleted"
            >
              <ChevronRight
                :size="16"
                class="transition-transform duration-200"
                :class="{ 'rotate-90': showCompleted }"
              />
              Completed
              <span class="font-normal tabular-nums">{{ groups.completed.length }}</span>
            </button>
            <ul v-if="showCompleted" class="space-y-px" aria-label="Completed items">
              <ItemRow
                v-for="item in groups.completed"
                :key="item.id"
                :item="item"
                :selected="ui.selectedId === item.id"
                :active="itemId === item.id"
                :show-list="showListBadge"
                :marked="markedSet.has(item.id)"
                :selecting="selecting"
                @open="(e) => onRowClick(item, e)"
                @open-tab="openInTab(item)"
                @mark="toggleMark(item)"
              />
            </ul>
          </section>

          <section v-if="suggestions.length" class="mt-6" aria-label="Plan your day">
            <button
              type="button"
              class="flex items-center gap-1.5 rounded-lg px-3 py-2 text-[14px] font-semibold text-muted hover:text-ink"
              :aria-expanded="showSuggestions"
              @click="showSuggestions = !showSuggestions"
            >
              <ChevronRight
                :size="16"
                class="transition-transform duration-200"
                :class="{ 'rotate-90': showSuggestions }"
              />
              Plan your day
            </button>
            <ul v-if="showSuggestions" class="space-y-px" aria-label="Suggestions for today">
              <li
                v-for="s in suggestions"
                :key="s.id"
                class="flex items-center gap-3 rounded-xl px-3 py-2 hover:bg-fill"
              >
                <button
                  type="button"
                  class="flex size-7 shrink-0 items-center justify-center rounded-full text-accent hover:bg-accent-soft"
                  :aria-label="`Add ${s.title || 'Untitled'} to Today`"
                  title="Add to Today"
                  @click="addToToday(s)"
                >
                  <Plus :size="18" />
                </button>
                <button type="button" class="min-w-0 flex-1 text-left" @click="open(s)">
                  <span class="block truncate text-[15px] text-ink">{{
                    s.title || 'Untitled'
                  }}</span>
                  <span class="block truncate text-[12px] text-muted">
                    {{ data.listName(data.effectiveListId(s))
                    }}<template v-if="suggestionReason(s, now)">
                      · {{ suggestionReason(s, now) }}</template
                    >
                  </span>
                </button>
              </li>
            </ul>
          </section>
        </template>
      </div>

      <AddSheet
        v-if="ui.addSheetOpen"
        :default-list-id="defaultListId"
        :force-kind="forceKind"
        :in-today="isToday"
        @saved="onSaved"
        @close="ui.addSheetOpen = false"
      />
      <button
        v-if="!selecting"
        type="button"
        class="absolute right-5 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-black/20 transition-[filter,scale] duration-150 hover:brightness-110 active:scale-95 md:right-6 md:bottom-6"
        aria-label="New item"
        title="New item (C)"
        data-new-item
        @click="createAndOpen()"
      >
        <Plus :size="26" />
      </button>
    </section>

    <Transition :name="wide ? '' : 'slide'">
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
        <EditorTabs
          v-if="showTabs"
          :active-id="openItem.id"
          @go="goToTab"
          @close="closeTab"
          @new="createAndOpen(true)"
        />
        <ItemEditor :key="openItem.id" class="flex-1" :item="openItem" @close="closeEditor" />
      </aside>
    </Transition>

    <Transition name="bulk">
      <BulkBar
        v-if="selecting"
        :in-trash="isTrash"
        :total="navItems.length"
        @select-all="selectAll"
      />
    </Transition>

    <ShareDialog v-if="supabaseConfigured" />
    <ListDialog :open="dialogOpen" :list="list" @close="dialogOpen = false" />
  </div>
</template>
