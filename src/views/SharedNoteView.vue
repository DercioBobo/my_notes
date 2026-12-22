<script setup lang="ts">
/**
 * What someone sees when they open a share link: one item, to read or (if allowed) to edit.
 * It works without an account and touches nothing else: no lists, no local database.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { CircleCheck, Eye, FileX, PencilLine, StickyNote } from '@lucide/vue'
import EditorToolbar from '@/components/EditorToolbar.vue'
import EmptyState from '@/components/EmptyState.vue'
import { NOTE_ATTRS, noteExtensions, readBody, showBody } from '@/lib/editor'
import { fetchShared, NoteTooBig, saveShared, type SharedNote } from '@/lib/share'

const SAVE_MS = 700
const REFRESH_MS = 10_000
const RETRY_MS = 5_000

const route = useRoute()
const token = computed(() => decodeURIComponent(route.hash.replace(/^#/, '')))

const phase = ref<'loading' | 'ready' | 'gone' | 'offline'>('loading')
/** The version on the server that the text here is based on. */
const note = shallowRef<SharedNote | null>(null)
/** The newer version, when someone else changed the item while you were typing. */
const conflict = shallowRef<SharedNote | null>(null)
const status = ref<'saved' | 'saving' | 'error' | 'too-big' | null>(null)
const locked = ref(false)

const title = ref('')
const titleEl = ref<HTMLTextAreaElement | null>(null)
const canEdit = computed(() => !!note.value?.canEdit && phase.value === 'ready')

const editor = useEditor({
  content: '',
  editable: false,
  extensions: noteExtensions(),
  editorProps: { attributes: { ...NOTE_ATTRS, class: 'prose-note min-h-[40vh] pb-24' } },
  onUpdate: () => edited(),
})

watch([canEdit, editor], () => editor.value?.setEditable(canEdit.value, false))

function autosize() {
  const el = titleEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = el.scrollHeight + 'px'
}

/** Shows a version from the server. */
function show(n: SharedNote) {
  note.value = n
  phase.value = 'ready'
  if (title.value !== n.title) title.value = n.title
  if (editor.value) showBody(editor.value, n.body)
  document.title = `${n.title || 'Untitled'} · My Notes`
  nextTick(autosize)
}

// ------------------------------------------------------------ save
/** Something typed here is not on the server yet. */
let dirty = false
let saving = false
let timer: ReturnType<typeof setTimeout> | undefined

function edited() {
  if (!canEdit.value) return
  dirty = true
  status.value = 'saving'
  if (!conflict.value) saveSoon(SAVE_MS)
}

function saveSoon(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(save, ms)
}

const sameText = (a: SharedNote, b: SharedNote) =>
  a.title === b.title && canonical(a.body) === canonical(b.body)

/** JSON with sorted keys, so two copies of a document can be compared. */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  )
}

async function save() {
  clearTimeout(timer)
  const ed = editor.value
  const base = note.value
  if (!ed || !base || !dirty || saving || conflict.value || !canEdit.value) return
  saving = true
  dirty = false
  const forToken = token.value
  try {
    const { body, text } = readBody(ed)
    const edit = { title: title.value.replace(/\s*\n\s*/g, ' '), body, text }
    let r = await saveShared(forToken, edit, base.updatedAt)
    // Only a pin, a list or a reminder changed: not a conflict for the reader.
    if (r.status === 'conflict' && sameText(r.note, base)) {
      r = await saveShared(forToken, edit, r.note.updatedAt)
    }
    if (forToken !== token.value) return
    if (r.status === 'saved') {
      note.value = r.note
      status.value = dirty ? 'saving' : 'saved'
    } else {
      dirty = true
      if (r.status === 'conflict') conflict.value = r.note
      else {
        // Keep the text on screen, so it can still be copied.
        locked.value = true
        note.value = { ...base, canEdit: false }
        status.value = null
      }
    }
  } catch (e) {
    dirty = true
    if (e instanceof NoteTooBig) {
      // Trying again won't help: wait for the next change (e.g. a picture removed).
      status.value = 'too-big'
      return
    }
    console.warn('Could not save the shared note', e)
    status.value = 'error'
    saveSoon(RETRY_MS)
  } finally {
    saving = false
    if (dirty && status.value === 'saving' && !conflict.value) saveSoon(SAVE_MS)
  }
}

function useTheirs() {
  const n = conflict.value
  if (!n) return
  conflict.value = null
  dirty = false
  status.value = null
  show(n)
}

function keepMine() {
  const n = conflict.value
  if (!n) return
  conflict.value = null
  note.value = n
  status.value = 'saving'
  save()
}

// ------------------------------------------------------------ load and stay up to date
async function refresh() {
  if (dirty || saving || locked.value || conflict.value) return
  const forToken = token.value
  if (!forToken) {
    phase.value = 'gone'
    return
  }
  try {
    const n = await fetchShared(forToken)
    // Typed (or another link opened) while waiting: this answer is old.
    if (forToken !== token.value || dirty || saving) return
    if (!n) {
      note.value = null
      phase.value = 'gone'
    } else if (!note.value || n.updatedAt >= note.value.updatedAt) show(n)
  } catch (e) {
    console.warn('Could not load the shared note', e)
    if (forToken === token.value && !note.value) phase.value = 'offline'
  }
}

watch(token, () => {
  clearTimeout(timer)
  dirty = false
  locked.value = false
  conflict.value = null
  status.value = null
  note.value = null
  phase.value = 'loading'
  refresh()
})

function onVisible() {
  if (document.visibilityState === 'visible') refresh()
  else save()
}
function onLeave(e: BeforeUnloadEvent) {
  if ((dirty || saving) && !locked.value) e.preventDefault()
}

let poll: ReturnType<typeof setInterval> | undefined
const robots = document.createElement('meta')
robots.name = 'robots'
robots.content = 'noindex'

onMounted(() => {
  document.head.append(robots)
  refresh()
  poll = setInterval(() => {
    if (document.visibilityState === 'visible') refresh()
  }, REFRESH_MS)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('online', refresh)
  window.addEventListener('beforeunload', onLeave)
})
onBeforeUnmount(() => {
  save()
  clearTimeout(timer)
  clearInterval(poll)
  robots.remove()
  document.title = 'My Notes'
  document.removeEventListener('visibilitychange', onVisible)
  window.removeEventListener('online', refresh)
  window.removeEventListener('beforeunload', onLeave)
})

const statusText = computed(() => {
  if (conflict.value) return 'Not saved'
  if (status.value === 'saved') return 'Saved'
  if (status.value === 'saving') return 'Saving…'
  if (status.value === 'too-big')
    return 'Not saved: too big (20 MB with pictures). Remove a picture.'
  return status.value === 'error' ? 'Not saved. Trying again…' : ''
})
</script>

<template>
  <main class="h-full overflow-y-auto bg-surface">
    <div
      class="mx-auto max-w-[720px] px-5 pt-[max(1.25rem,env(safe-area-inset-top))] md:px-8 md:pt-8"
    >
      <p v-if="phase === 'loading'" class="py-20 text-center text-muted" role="status">Loading…</p>
      <EmptyState
        v-else-if="phase === 'gone'"
        :icon="FileX"
        title="This link doesn’t work"
        text="It was stopped, or the item was deleted. Ask the person who sent it for a new one."
      />
      <div v-else-if="phase === 'offline'" class="py-20 text-center">
        <p class="mb-4 text-muted" role="alert">Could not load the note. Check your connection.</p>
        <button type="button" class="btn-primary" @click="refresh">Try again</button>
      </div>

      <div v-show="phase === 'ready'">
        <div class="mb-4 flex items-center gap-2 text-[13px] text-muted">
          <span class="flex items-center gap-1.5 rounded-full bg-fill px-2.5 py-1 font-medium">
            <PencilLine v-if="canEdit" :size="13" /><Eye v-else :size="13" />
            {{ canEdit ? 'Shared · you can edit' : 'Shared · view only' }}
          </span>
          <span
            class="flex-1 text-right"
            :class="status === 'error' || status === 'too-big' ? 'text-danger' : ''"
            role="status"
            >{{ statusText }}</span
          >
        </div>

        <p
          v-if="locked"
          class="mb-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger"
          role="alert"
        >
          Editing was turned off, so your last changes were not saved. Copy them if you need them.
        </p>
        <div v-if="conflict" class="mb-4 rounded-xl bg-fill p-3 text-[14px]" role="alert">
          <p>Someone else changed this note while you were typing. Which version do you want?</p>
          <div class="mt-2 flex flex-wrap gap-2">
            <button type="button" class="btn-plain h-8 px-3 text-[13px]" @click="useTheirs">
              Show their version
            </button>
            <button type="button" class="btn-plain h-8 px-3 text-[13px]" @click="keepMine">
              Replace it with mine
            </button>
          </div>
        </div>

        <div class="mb-4 flex items-start gap-2">
          <span
            class="mt-1 flex size-7 shrink-0 items-center justify-center text-accent"
            role="img"
            :aria-label="note?.kind === 'note' ? 'Note' : note?.completed ? 'Done' : 'Task'"
          >
            <StickyNote v-if="note?.kind === 'note'" :size="20" />
            <CircleCheck v-else :size="20" :class="note?.completed ? '' : 'text-faint'" />
          </span>
          <label class="sr-only" for="shared-title">Title</label>
          <textarea
            id="shared-title"
            ref="titleEl"
            v-model="title"
            rows="1"
            maxlength="2000"
            placeholder="Untitled"
            :readonly="!canEdit"
            class="w-full resize-none overflow-hidden bg-transparent text-[26px] leading-tight font-bold tracking-tight text-ink outline-none placeholder:text-faint"
            @input="(autosize(), edited())"
            @keydown.enter.prevent="editor?.commands.focus('start')"
          />
        </div>

        <div v-if="editor && canEdit" class="sticky top-2 z-10 mb-4 flex justify-center">
          <EditorToolbar :editor="editor" />
        </div>
        <EditorContent :editor="editor" />
      </div>
    </div>
  </main>
</template>
