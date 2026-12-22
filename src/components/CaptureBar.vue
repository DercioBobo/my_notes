<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CircleCheck, CornerDownLeft, Inbox, Mic, Plus, Square, StickyNote } from '@lucide/vue'
import { listen, voiceAvailable, type Listening } from '@/lib/voice'
import CaptureChips from './CaptureChips.vue'
import { captureItem, setReminder, type CaptureResult } from '@/db/repo'
import { INBOX_ID, type ItemKind } from '@/db/types'
import { parseCapture, tagAtCaret } from '@/lib/parseCapture'
import { formatWhen } from '@/lib/when'
import { formatRepeat } from '@/lib/repeat'
import { normalizeName, tagToListName } from '@/lib/text'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { listColorVar } from '@/composables/useItemActions'

const props = withDefaults(
  defineProps<{
    /** List used when the text has no #tag. */
    defaultListId?: string
    /** Larger standalone style for the desktop quick-capture window. */
    standalone?: boolean
    /** Always make this kind (the Notes view only makes notes). */
    forceKind?: ItemKind
    /** Captured in the Today view: the new item is added to Today. */
    planToday?: boolean
    /** List suggestions above the bar (the phone sheet sits at the bottom). */
    suggestUp?: boolean
    /** The reminder when the text gives none (the Calendar: the chosen day). */
    defaultRemindAt?: number
    /** Text shown when empty, instead of "New task in Inbox". */
    hint?: string
  }>(),
  {
    defaultListId: INBOX_ID,
    standalone: false,
    forceKind: undefined,
    planToday: false,
    suggestUp: false,
    defaultRemindAt: undefined,
    hint: undefined,
  },
)
const emit = defineEmits<{
  saved: [result: CaptureResult, stay: boolean]
  escape: []
  text: [value: string]
}>()

const data = useDataStore()
const ui = useUiStore()
const settings = useSettingsStore()
const input = ref<HTMLInputElement | null>(null)
const text = ref('')
const caret = ref(0)
const active = ref(0)
const focused = ref(false)

/** The desktop quick-capture window only saves; the main window opens the new item. */
const opensDetails = computed(
  () => !props.standalone && settings.openAfterCapture && kind.value === 'note',
)

const targetName = computed(() =>
  props.defaultListId === INBOX_ID ? 'Inbox' : data.listName(props.defaultListId),
)

// ------------------------------------------------------------ task / note, reminder preview
/** Words the user said are not a time (× on the chip), for the item being typed. */
const ignoredWhen = ref<string | null>(null)
const parseOptions = computed(() => ({
  plainTimes: settings.plainTimes,
  ignorePlain: ignoredWhen.value,
}))
const parsed = computed(() =>
  text.value.trim() ? parseCapture(text.value, new Date(), parseOptions.value) : null,
)

/** The chip's ×: keep "tomorrow" (or whatever was read) as words in the title. */
function ignoreWhen() {
  ignoredWhen.value = parsed.value?.plainWhen ?? null
  focus()
}
/** The default for new items: the switch on the left (or the view's own kind). */
const baseKind = computed<ItemKind>(() => props.forceKind ?? settings.captureKind)
/** Chosen with the chip (or Alt+N) for the item being typed only. Reset after saving. */
const entryKind = ref<ItemKind | null>(null)
/** What Enter will save: the chip, else the text ("- " task, " // " note), else the default. */
const kind = computed(() => entryKind.value ?? parsed.value?.kind ?? baseKind.value)
watch(text, (t) => {
  if (!t) {
    entryKind.value = null
    ignoredWhen.value = null
  }
})

function setEntryKind(k: ItemKind) {
  entryKind.value = k
  focus()
}
const placeholder = computed(() => props.hint ?? `New ${baseKind.value} in ${targetName.value}`)
const whenLabel = computed(() => {
  const p = parsed.value
  if (p?.remindAt == null) return null
  return p.repeat ? `${formatRepeat(p.repeat)} · ${formatWhen(p.remindAt)}` : formatWhen(p.remindAt)
})

function toggleKind() {
  entryKind.value = null
  if (props.forceKind) return
  settings.captureKind = settings.captureKind === 'task' ? 'note' : 'task'
  focus()
}

// ------------------------------------------------------------ #list suggestions
const tag = computed(() => (focused.value ? tagAtCaret(text.value, caret.value) : null))

interface Suggestion {
  name: string
  tag: string
  color: string | null
  isNew: boolean
}

const suggestions = computed<Suggestion[]>(() => {
  const t = tag.value
  if (!t) return []
  const q = normalizeName(t.query)
  const all = [
    { name: 'Inbox', color: null as string | null },
    ...data.lists.map((l) => ({ name: l.name, color: listColorVar(l.color) })),
  ]
  const matches = all
    .filter((l) => normalizeName(l.name).includes(q))
    .sort(
      (a, b) =>
        Number(normalizeName(b.name).startsWith(q)) - Number(normalizeName(a.name).startsWith(q)),
    )
    .slice(0, 6)
    .map((l) => ({ ...l, tag: tagFor(l.name), isNew: false }))
  if (q && !all.some((l) => normalizeName(l.name) === q)) {
    matches.push({ name: tagToListName(t.query), tag: t.query, color: null, isNew: true })
  }
  return matches
})

/** A tag that can be typed for a list name ("Work Stuff" -> "WorkStuff"). */
function tagFor(name: string) {
  return name.replace(/[^\p{L}\p{N}_-]/gu, '')
}

const exactMatch = computed(() => {
  const t = tag.value
  if (!t?.query) return false
  const q = normalizeName(t.query)
  return q === 'inbox' || data.lists.some((l) => normalizeName(l.name) === q)
})

const showSuggestions = computed(() => suggestions.value.length > 0)

watch(suggestions, () => (active.value = 0))

function syncCaret() {
  caret.value = input.value?.selectionStart ?? text.value.length
}

async function accept(s: Suggestion) {
  const t = tag.value
  if (!t) return
  const before = text.value.slice(0, t.start)
  const after = text.value.slice(t.end).replace(/^\s*/, '')
  const insert = `#${s.tag} `
  text.value = before + insert + after
  await nextTick()
  const pos = before.length + insert.length
  input.value?.setSelectionRange(pos, pos)
  syncCaret()
}

// ------------------------------------------------------------ save
/** `stay`: keep typing here instead of opening the new item (Shift+Enter). */
async function save(stay = false) {
  const value = text.value
  if (!value.trim()) return
  // Clear right away so the next item can be typed immediately.
  text.value = ''
  caret.value = 0
  try {
    const chosen = entryKind.value
    entryKind.value = null
    const options = parseOptions.value
    ignoredWhen.value = null
    const result = await captureItem(
      value,
      props.defaultListId,
      baseKind.value,
      chosen,
      options,
      !!props.planToday,
    )
    if (!result) {
      text.value = value
      return
    }
    if (props.defaultRemindAt !== undefined && result.item.remindAt === null) {
      await setReminder(result.item.id, props.defaultRemindAt)
      result.item.remindAt = props.defaultRemindAt
    }
    emit('saved', result, stay)
  } catch (e) {
    console.error(e)
    text.value = value
    ui.toast('Could not save. Please try again.')
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  // Alt+N: switch the item being typed between task and note (the default when empty).
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN') {
    e.preventDefault()
    if (text.value.trim()) setEntryKind(kind.value === 'task' ? 'note' : 'task')
    else toggleKind()
    return
  }
  if (showSuggestions.value) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      active.value = (active.value + 1) % suggestions.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      active.value = (active.value - 1 + suggestions.value.length) % suggestions.value.length
      return
    }
    const s = suggestions.value[active.value]
    // Tab always completes. Enter completes only a partly typed *existing* list
    // ("#mo" -> "#Movies"); for a brand-new list ("#movies") Enter saves right away.
    const enterCompletes = e.key === 'Enter' && !exactMatch.value && s && !s.isNew
    if (s && (e.key === 'Tab' || enterCompletes)) {
      e.preventDefault()
      accept(s)
      return
    }
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    save(e.shiftKey || e.ctrlKey || e.metaKey)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    if (text.value) text.value = ''
    else {
      input.value?.blur()
      emit('escape')
    }
  } else if (e.key === 'ArrowDown' && !text.value) {
    // Jump from the capture bar into the list.
    e.preventDefault()
    input.value?.blur()
    window.dispatchEvent(new CustomEvent('mynotes:select-first'))
  }
}

// ------------------------------------------------------------ voice
const canSpeak = voiceAvailable()
const listening = ref<Listening | null>(null)

function toggleVoice() {
  if (listening.value) {
    listening.value.stop()
    return
  }
  const before = text.value.trim()
  const join = (words: string) => (before ? `${before} ${words}` : words)
  listening.value = listen(
    (words) => {
      text.value = join(words)
      caret.value = text.value.length
    },
    (error) => {
      listening.value = null
      if (error) ui.toast(error)
      focus()
    },
  )
  if (!listening.value) ui.toast('Speech is not available here.')
}
onBeforeUnmount(() => listening.value?.stop())

function focus() {
  input.value?.focus({ preventScroll: true })
}

/** Replaces the text (the sheet's quick buttons), cursor at the end. */
function setText(value: string) {
  text.value = value
  caret.value = value.length
  focus()
  nextTick(() => input.value?.setSelectionRange(value.length, value.length))
}
watch(text, (v) => emit('text', v))

watch(() => ui.captureFocusTick, focus)
onMounted(focus)
defineExpose({ focus, setText })
</script>

<template>
  <div class="relative">
    <form
      class="glass flex items-center gap-2 rounded-2xl pr-2 pl-3.5 transition-shadow duration-200"
      :class="[standalone ? 'h-14' : 'h-12', focused ? 'ring-2 ring-accent/30' : '']"
      role="search"
      @submit.prevent="save()"
    >
      <button
        type="button"
        class="-ml-1.5 flex size-8 shrink-0 items-center justify-center rounded-full text-accent transition-colors hover:bg-fill"
        :title="
          settings.captureKind === 'task'
            ? 'Making tasks. Click to make notes instead'
            : 'Making notes. Click to make tasks instead'
        "
        :aria-label="
          settings.captureKind === 'task'
            ? 'New items are tasks. Switch to notes'
            : 'New items are notes. Switch to tasks'
        "
        data-capture-kind
        @mousedown.prevent
        @click="toggleKind"
      >
        <StickyNote v-if="kind === 'note'" :size="18" />
        <CircleCheck v-else :size="18" />
      </button>
      <input
        ref="input"
        v-model="text"
        type="text"
        enterkeyhint="done"
        autocomplete="off"
        autocapitalize="sentences"
        spellcheck="true"
        :aria-label="placeholder"
        aria-autocomplete="list"
        :aria-expanded="showSuggestions"
        aria-controls="capture-suggestions"
        :placeholder="placeholder"
        class="h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted"
        :class="standalone ? 'text-[18px]' : 'text-[16px]'"
        data-capture-input
        @keydown="onKeydown"
        @input="syncCaret"
        @click="syncCaret"
        @keyup="syncCaret"
        @focus="focused = true"
        @blur="focused = false"
      />
      <CaptureChips
        v-if="text.trim()"
        class="hidden sm:flex"
        :kind="kind"
        :when-label="whenLabel"
        :when-plain="parsed?.plainWhen ?? null"
        @set-kind="setEntryKind"
        @ignore-when="ignoreWhen"
      />
      <span
        v-if="text"
        class="hidden items-center gap-1 text-[12px] text-faint lg:flex"
        aria-hidden="true"
      >
        <CornerDownLeft :size="13" /> {{ opensDetails ? 'open · Shift+↵ add another' : 'to save' }}
      </span>
      <span
        v-else-if="focused"
        class="hidden text-[12px] whitespace-nowrap text-faint md:inline"
        aria-hidden="true"
        >#list · ! pin · tomorrow 9am · every mon · // note</span
      >
      <button
        v-if="canSpeak"
        type="button"
        class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
        :class="
          listening
            ? 'animate-pulse bg-danger text-white'
            : 'text-muted hover:bg-fill hover:text-ink'
        "
        :aria-label="listening ? 'Stop listening' : 'Speak instead of typing'"
        :aria-pressed="!!listening"
        :title="listening ? 'Stop listening' : 'Speak (e.g. “remind me to call mom tomorrow at 9”)'"
        data-capture-voice
        @mousedown.prevent
        @click="toggleVoice"
      >
        <Square v-if="listening" :size="13" fill="currentColor" />
        <Mic v-else :size="18" />
      </button>
    </form>
    <!-- Phones: the chips get their own row, so the text keeps the full width. -->
    <CaptureChips
      v-if="text.trim()"
      class="mt-1.5 px-1 sm:hidden"
      :kind="kind"
      :when-label="whenLabel"
      :when-plain="parsed?.plainWhen ?? null"
      @set-kind="setEntryKind"
      @ignore-when="ignoreWhen"
    />

    <Transition name="pop">
      <ul
        v-if="showSuggestions"
        id="capture-suggestions"
        role="listbox"
        class="glass absolute inset-x-0 z-30 overflow-hidden rounded-2xl p-1.5"
        :class="suggestUp ? 'bottom-full mb-2' : 'top-full mt-2'"
      >
        <li
          v-for="(s, i) in suggestions"
          :key="s.name + s.isNew"
          role="option"
          :aria-selected="i === active"
          class="flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-[14px]"
          :class="i === active ? 'bg-accent text-on-accent' : 'text-ink hover:bg-fill'"
          @mousedown.prevent="accept(s)"
          @mouseenter="active = i"
        >
          <Inbox v-if="s.name === 'Inbox' && !s.isNew" :size="15" />
          <Plus v-else-if="s.isNew" :size="15" />
          <span
            v-else
            class="size-2.5 rounded-full ring-1 ring-white/40"
            :style="{ background: s.color ?? 'var(--accent)' }"
          />
          <span class="flex-1 truncate">
            <template v-if="s.isNew">Create list “{{ s.name }}”</template>
            <template v-else>{{ s.name }}</template>
          </span>
          <span class="text-[12px] opacity-60">{{ i === active ? 'Tab' : '' }}</span>
        </li>
      </ul>
    </Transition>
  </div>
</template>
