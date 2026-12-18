<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Placeholder } from '@tiptap/extensions'
import { ArchiveRestore, ChevronDown, ChevronLeft, Ellipsis, Pin, X } from '@lucide/vue'
import EditorToolbar from './EditorToolbar.vue'
import RoundCheck from './RoundCheck.vue'
import { INBOX_ID, type ItemRecord } from '@/db/types'
import { daysLeftInTrash, setBody, updateItem } from '@/db/repo'
import { relativeTime } from '@/lib/time'
import { useDataStore } from '@/stores/data'
import { useMenuStore } from '@/stores/menu'
import { listColorVar, useItemActions } from '@/composables/useItemActions'

const props = defineProps<{ item: ItemRecord }>()
const emit = defineEmits<{ close: [] }>()

const data = useDataStore()
const menu = useMenuStore()
const actions = useItemActions()

const inTrash = computed(() => !!props.item.deletedAt)
const listId = computed(() => data.effectiveListId(props.item))
const list = computed(() => (listId.value === INBOX_ID ? null : data.listById.get(listId.value)))

// ------------------------------------------------------------ title (auto-save)
const title = ref(props.item.title)
const titleEl = ref<HTMLTextAreaElement | null>(null)
let titleTimer: ReturnType<typeof setTimeout> | undefined

function saveTitleSoon() {
  clearTimeout(titleTimer)
  titleTimer = setTimeout(flushTitle, 400)
}

function flushTitle() {
  clearTimeout(titleTimer)
  titleTimer = undefined
  const value = title.value.replace(/\s*\n\s*/g, ' ')
  if (value !== props.item.title) updateItem(props.item.id, { title: value })
}

function autosize() {
  const el = titleEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = el.scrollHeight + 'px'
}

function onTitleKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault()
    flushTitle()
    editor.value?.commands.focus('start')
  } else if (e.key === 'Escape') {
    e.preventDefault()
    flushTitle()
    emit('close')
  }
}

// ------------------------------------------------------------ body (auto-save)
let bodyTimer: ReturnType<typeof setTimeout> | undefined

// Must be registered BEFORE useEditor(): Vue runs unmount hooks in order, and useEditor's
// own hook destroys the editor. Saving first means the last keystrokes are never lost.
onBeforeUnmount(() => flushAll())

const editor = useEditor({
  content: props.item.body ?? '',
  editable: !props.item.deletedAt,
  extensions: [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({ placeholder: 'Write a note…' }),
  ],
  editorProps: {
    attributes: {
      class: 'prose-note min-h-[45vh] pb-24',
      'aria-label': 'Note',
      role: 'textbox',
      'aria-multiline': 'true',
    },
    handleKeyDown: (_view, event) => {
      if (event.key === 'Escape') {
        flushBody()
        emit('close')
        return true
      }
      return false
    },
  },
  onUpdate: () => {
    clearTimeout(bodyTimer)
    bodyTimer = setTimeout(flushBody, 400)
  },
})

function flushBody() {
  clearTimeout(bodyTimer)
  const ed = editor.value
  if (!ed || bodyTimer === undefined) return
  bodyTimer = undefined
  const body = ed.isEmpty ? null : ed.getJSON()
  const text = ed.isEmpty ? '' : ed.getText({ blockSeparator: '\n' }).trim()
  setBody(props.item.id, body, text)
}

/** Saves anything still waiting (closing the editor, switching item, hiding the app). */
function flushAll() {
  if (titleTimer !== undefined) flushTitle()
  flushBody()
}

// A newer version arrived from another device: show it, unless you are typing here.
watch(
  () => props.item.updatedAt,
  () => {
    const ed = editor.value
    if (ed && bodyTimer === undefined && !ed.isFocused) {
      const incoming = JSON.stringify(props.item.body ?? null)
      const current = JSON.stringify(ed.isEmpty ? null : ed.getJSON())
      if (incoming !== current) ed.commands.setContent(props.item.body ?? '', { emitUpdate: false })
    }
    if (titleTimer === undefined && document.activeElement !== titleEl.value) {
      title.value = props.item.title
      nextTick(autosize)
    }
  },
)

watch(inTrash, (t) => editor.value?.setEditable(!t))

const onHide = () => {
  if (document.visibilityState === 'hidden') flushAll()
}

onMounted(() => {
  autosize()
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', flushAll)
  // A new, empty item: start typing the title; otherwise the body.
  if (!props.item.title) titleEl.value?.focus()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onHide)
  window.removeEventListener('pagehide', flushAll)
})

// ------------------------------------------------------------ header actions
function openListMenu(e: MouseEvent) {
  menu.openAt(e.currentTarget as HTMLElement, actions.moveEntries(props.item))
}

function openMore(e: MouseEvent) {
  flushAll()
  menu.openAt(e.currentTarget as HTMLElement, actions.menuEntries(props.item))
}

function close() {
  flushAll()
  emit('close')
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <header
      class="flex items-center gap-1 border-b border-line px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 md:px-3"
    >
      <button
        type="button"
        class="icon-btn md:hidden"
        aria-label="Back"
        title="Back"
        @click="close"
      >
        <ChevronLeft :size="22" />
      </button>
      <button
        v-if="!inTrash"
        type="button"
        class="flex h-8 min-w-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-muted transition-colors hover:bg-fill hover:text-ink"
        aria-label="Move to list"
        @click="openListMenu"
      >
        <span
          class="size-2.5 shrink-0 rounded-full"
          :style="{ background: list ? listColorVar(list.color) : 'var(--accent)' }"
        />
        <span class="truncate">{{ list?.name ?? 'Inbox' }}</span>
        <ChevronDown :size="14" class="shrink-0" />
      </button>
      <span class="flex-1" />
      <template v-if="!inTrash">
        <button
          type="button"
          class="icon-btn"
          :class="item.pinned ? 'text-(--c-orange) hover:text-(--c-orange)' : ''"
          :aria-label="item.pinned ? 'Unpin' : 'Pin'"
          :aria-pressed="item.pinned"
          :title="item.pinned ? 'Unpin' : 'Pin'"
          @click="actions.togglePin(item)"
        >
          <Pin :size="18" :fill="item.pinned ? 'currentColor' : 'none'" />
        </button>
        <button type="button" class="icon-btn" aria-label="More actions" @click="openMore">
          <Ellipsis :size="18" />
        </button>
      </template>
      <button
        type="button"
        class="icon-btn hidden md:inline-flex"
        aria-label="Close editor"
        title="Close (Esc)"
        @click="close"
      >
        <X :size="18" />
      </button>
    </header>

    <div
      v-if="inTrash"
      class="flex flex-wrap items-center gap-2 bg-fill px-5 py-3 text-[14px] text-muted"
      role="status"
    >
      <span class="flex-1"
        >In the Trash · deleted for ever in {{ daysLeftInTrash(item.deletedAt as number) }} days</span
      >
      <button type="button" class="btn-plain h-8 px-3 text-[13px]" @click="actions.restore(item)">
        <ArchiveRestore :size="15" /> Restore
      </button>
      <button type="button" class="btn-danger h-8 px-3 text-[13px]" @click="actions.purge(item)">
        Delete forever
      </button>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[680px] px-5 pt-5 md:px-8">
        <div class="flex items-start gap-2">
          <RoundCheck
            v-if="!inTrash"
            :checked="item.completed"
            :color="list ? listColorVar(list.color) : undefined"
            :label="item.completed ? 'Mark as not done' : 'Mark as done'"
            class="mt-1"
            @toggle="actions.toggleComplete(item)"
          />
          <label class="sr-only" for="item-title">Title</label>
          <textarea
            id="item-title"
            ref="titleEl"
            v-model="title"
            rows="1"
            placeholder="Title"
            :readonly="inTrash"
            class="w-full resize-none overflow-hidden bg-transparent text-[24px] leading-tight font-bold tracking-tight text-ink outline-none placeholder:text-faint"
            :class="item.completed ? 'text-muted line-through decoration-2' : ''"
            @input="(autosize(), saveTitleSoon())"
            @keydown="onTitleKey"
            @blur="flushTitle"
          />
        </div>
        <p class="mt-1 mb-4 pl-9 text-[12px] text-muted">
          Edited {{ relativeTime(item.updatedAt) }}
        </p>

        <div v-if="editor && !inTrash" class="sticky top-2 z-10 mb-4 flex justify-center">
          <EditorToolbar :editor="editor" />
        </div>

        <EditorContent :editor="editor" />
      </div>
    </div>
  </div>
</template>
