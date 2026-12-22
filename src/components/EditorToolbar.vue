<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Palette,
  SquareCode,
  Table,
} from '@lucide/vue'
import { modKey } from '@/lib/platform'
import { NOTE_COLORS } from '@/lib/noteColors'

const props = defineProps<{ editor: Editor }>()

type Btn = {
  label: string
  icon: typeof Bold
  active: () => boolean
  run: () => void
  keys?: string
  /** Not shown on phones, where the toolbar has little room. */
  hideOnPhone?: boolean
}

const ed = () => props.editor.chain().focus()

const groups: Btn[][] = [
  [
    {
      label: 'Heading',
      icon: Heading1,
      active: () => props.editor.isActive('heading', { level: 1 }),
      run: () => ed().toggleHeading({ level: 1 }).run(),
      keys: `${modKey}+Alt+1`,
    },
    {
      label: 'Subheading',
      icon: Heading2,
      active: () => props.editor.isActive('heading', { level: 2 }),
      run: () => ed().toggleHeading({ level: 2 }).run(),
      keys: `${modKey}+Alt+2`,
    },
  ],
  [
    {
      label: 'Bold',
      icon: Bold,
      active: () => props.editor.isActive('bold'),
      run: () => ed().toggleBold().run(),
      keys: `${modKey}+B`,
    },
    {
      label: 'Italic',
      icon: Italic,
      active: () => props.editor.isActive('italic'),
      run: () => ed().toggleItalic().run(),
      keys: `${modKey}+I`,
    },
  ],
  [
    {
      label: 'Bulleted list',
      icon: List,
      active: () => props.editor.isActive('bulletList'),
      run: () => ed().toggleBulletList().run(),
      keys: `${modKey}+Shift+8`,
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      active: () => props.editor.isActive('orderedList'),
      run: () => ed().toggleOrderedList().run(),
      keys: `${modKey}+Shift+7`,
    },
    {
      label: 'Checklist',
      icon: ListTodo,
      active: () => props.editor.isActive('taskList'),
      run: () => ed().toggleTaskList().run(),
      keys: `${modKey}+Shift+9`,
    },
  ],
  [
    {
      label: 'Code',
      icon: Code,
      active: () => props.editor.isActive('code'),
      run: () => ed().toggleCode().run(),
      keys: `${modKey}+E`,
      hideOnPhone: true,
    },
    {
      label: 'Code block',
      icon: SquareCode,
      active: () => props.editor.isActive('codeBlock'),
      run: () => ed().toggleCodeBlock().run(),
      keys: `${modKey}+Alt+C`,
      hideOnPhone: true,
    },
  ],
]

// ------------------------------------------------------------ popovers
/** Only one of link / colour / table is open at a time. */
const open = ref<'color' | 'table' | null>(null)
const toggle = (which: 'color' | 'table') => {
  linkOpen.value = false
  open.value = open.value === which ? null : which
}

// ------------------------------------------------------------ colour
const textColor = () => props.editor.getAttributes('textStyle').color as string | undefined
const bgColor = () => props.editor.getAttributes('textStyle').backgroundColor as string | undefined

function setText(value: string | null) {
  if (value) ed().setColor(value).run()
  else ed().unsetColor().run()
}
function setBg(value: string | null) {
  if (value) ed().setBackgroundColor(value).run()
  else ed().unsetBackgroundColor().run()
}

// ------------------------------------------------------------ table
const inTable = () => props.editor.isActive('table')

function onTable() {
  if (inTable()) toggle('table')
  else {
    open.value = null
    ed().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
  }
}

const tableActions: { label: string; run: () => void; danger?: boolean }[] = [
  { label: 'Add row above', run: () => ed().addRowBefore().run() },
  { label: 'Add row below', run: () => ed().addRowAfter().run() },
  { label: 'Add column left', run: () => ed().addColumnBefore().run() },
  { label: 'Add column right', run: () => ed().addColumnAfter().run() },
  { label: 'Header row on/off', run: () => ed().toggleHeaderRow().run() },
  { label: 'Delete row', run: () => ed().deleteRow().run(), danger: true },
  { label: 'Delete column', run: () => ed().deleteColumn().run(), danger: true },
  {
    label: 'Delete table',
    run: () => (ed().deleteTable().run(), (open.value = null)),
    danger: true,
  },
]

// ------------------------------------------------------------ link popover
const linkOpen = ref(false)
const linkUrl = ref('')
const linkInput = ref<HTMLInputElement | null>(null)

async function openLink() {
  open.value = null
  linkUrl.value = (props.editor.getAttributes('link').href as string | undefined) ?? ''
  linkOpen.value = true
  await nextTick()
  linkInput.value?.focus()
  linkInput.value?.select()
}

function applyLink() {
  const url = linkUrl.value.trim()
  const chain = props.editor.chain().focus().extendMarkRange('link')
  if (!url) chain.unsetLink().run()
  else {
    const href = /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`
    chain.setLink({ href }).run()
  }
  linkOpen.value = false
}

function onLinkKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    linkOpen.value = false
    props.editor.commands.focus()
  }
}
</script>

<template>
  <div class="relative">
    <div
      class="glass flex items-center gap-0.5 overflow-x-auto rounded-full p-1"
      role="toolbar"
      aria-label="Formatting"
    >
      <template v-for="(group, gi) in groups" :key="gi">
        <span
          v-if="gi"
          class="mx-0.5 h-5 w-px shrink-0 bg-line"
          :class="{ 'max-md:hidden': group.every((b) => b.hideOnPhone) }"
          aria-hidden="true"
        />
        <button
          v-for="b in group"
          :key="b.label"
          type="button"
          class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
          :class="[
            b.active() ? 'bg-accent text-on-accent' : 'text-muted hover:bg-fill hover:text-ink',
            { 'max-md:hidden': b.hideOnPhone },
          ]"
          :aria-label="b.label"
          :aria-pressed="b.active()"
          :title="b.keys ? `${b.label} (${b.keys})` : b.label"
          @mousedown.prevent
          @click="b.run"
        >
          <component :is="b.icon" :size="16" />
        </button>
      </template>
      <span class="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden="true" />
      <button
        type="button"
        class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
        :class="
          editor.isActive('link')
            ? 'bg-accent text-on-accent'
            : 'text-muted hover:bg-fill hover:text-ink'
        "
        aria-label="Link"
        :aria-pressed="editor.isActive('link')"
        title="Link"
        @mousedown.prevent
        @click="openLink"
      >
        <Link :size="16" />
      </button>
      <span class="mx-0.5 h-5 w-px shrink-0 bg-line" aria-hidden="true" />
      <button
        type="button"
        class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
        :class="
          open === 'color' || textColor() || bgColor()
            ? 'bg-accent-soft text-accent'
            : 'text-muted hover:bg-fill hover:text-ink'
        "
        aria-label="Color"
        :aria-expanded="open === 'color'"
        title="Text and background color"
        @mousedown.prevent
        @click="toggle('color')"
      >
        <Palette :size="16" />
      </button>
      <button
        type="button"
        class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors"
        :class="inTable() ? 'bg-accent text-on-accent' : 'text-muted hover:bg-fill hover:text-ink'"
        :aria-label="inTable() ? 'Table options' : 'Insert table'"
        :aria-expanded="inTable() ? open === 'table' : undefined"
        :title="inTable() ? 'Table options' : 'Insert table'"
        @mousedown.prevent
        @click="onTable"
      >
        <Table :size="16" />
      </button>
    </div>

    <template v-if="open">
      <div class="fixed inset-0 z-20" @mousedown.prevent @click="open = null" />
      <Transition name="pop" appear>
        <div
          v-if="open === 'color'"
          class="absolute top-full right-0 z-30 mt-2 w-[248px] rounded-2xl border border-line bg-raised p-3 shadow-xl"
          @mousedown.prevent
        >
          <p class="mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">Text</p>
          <div class="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              class="swatch"
              :class="!textColor() ? 'ring-2 ring-accent' : ''"
              aria-label="Default text color"
              title="Default"
              @click="setText(null)"
            >
              A
            </button>
            <button
              v-for="c in NOTE_COLORS"
              :key="c.name"
              type="button"
              class="swatch"
              :class="textColor() === c.text ? 'ring-2 ring-accent' : ''"
              :style="{ color: c.text }"
              :aria-label="`${c.name} text`"
              :title="c.name"
              @click="setText(c.text)"
            >
              A
            </button>
          </div>
          <p class="mt-3 mb-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
            Background
          </p>
          <div class="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              class="swatch"
              :class="!bgColor() ? 'ring-2 ring-accent' : ''"
              aria-label="No background"
              title="None"
              @click="setBg(null)"
            >
              A
            </button>
            <button
              v-for="c in NOTE_COLORS"
              :key="c.name"
              type="button"
              class="swatch"
              :class="bgColor() === c.bg ? 'ring-2 ring-accent' : ''"
              :style="{ background: c.bg }"
              :aria-label="`${c.name} background`"
              :title="c.name"
              @click="setBg(c.bg)"
            >
              A
            </button>
          </div>
        </div>
        <div
          v-else-if="open === 'table' && inTable()"
          class="absolute top-full right-0 z-30 mt-2 w-52 rounded-2xl border border-line bg-raised p-1.5 shadow-xl"
          role="menu"
          aria-label="Table options"
          @mousedown.prevent
        >
          <template v-for="(a, i) in tableActions" :key="a.label">
            <div v-if="i === 5" class="mx-2 my-1 h-px bg-line" />
            <button
              type="button"
              role="menuitem"
              class="flex w-full items-center rounded-xl px-2.5 py-1.5 text-left text-[14px] hover:bg-fill"
              :class="a.danger ? 'text-danger' : 'text-ink'"
              @click="a.run"
            >
              {{ a.label }}
            </button>
          </template>
        </div>
      </Transition>
    </template>

    <Transition name="pop">
      <form
        v-if="linkOpen"
        class="absolute top-full right-0 z-30 mt-2 flex w-72 items-center gap-2 rounded-2xl border border-line bg-raised p-2 shadow-xl"
        @submit.prevent="applyLink"
      >
        <input
          ref="linkInput"
          v-model="linkUrl"
          type="url"
          inputmode="url"
          placeholder="Paste or type a link"
          aria-label="Link address"
          class="field h-9 flex-1"
          @keydown="onLinkKey"
          @blur="linkOpen = false"
        />
        <button type="submit" class="btn-primary h-9 px-3 text-[14px]" @mousedown.prevent>
          {{ linkUrl.trim() ? 'Apply' : 'Remove' }}
        </button>
      </form>
    </Transition>
  </div>
</template>
