<script setup lang="ts">
import { X } from '@lucide/vue'
import AppModal from './AppModal.vue'
import { isTauri, modKey } from '@/lib/platform'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()

const groups: { title: string; rows: [string[], string][] }[] = [
  {
    title: 'General',
    rows: [
      [[modKey, 'K'], 'Search'],
      [['N'], 'New item (jump to capture bar)'],
      [['/'], 'New item (jump to capture bar)'],
      [['C'], 'New item (the + button): a task in the capture bar, a note opened'],
      [[modKey, '\\'], 'Hide or show the sidebar'],
      [[modKey, ','], 'Settings'],
      [['?'], 'Show these shortcuts'],
    ],
  },
  {
    title: 'Lists',
    rows: [
      [['1'], 'Inbox'],
      [['2–9'], 'Your lists, in sidebar order'],
      [['['], 'Previous list'],
      [[']'], 'Next list'],
    ],
  },
  {
    title: 'Items',
    rows: [
      [['J', '↓'], 'Next item'],
      [['K', '↑'], 'Previous item'],
      [['Enter'], 'Open'],
      [['Shift', 'Enter'], 'Open in a new tab (also middle-click)'],
      [['Alt', '1–9'], 'Go to that tab'],
      [['X'], 'Tick off (tasks)'],
      [['T'], 'Change task ↔ note'],
      [['R'], 'Remind me…'],
      [['P'], 'Pin / unpin'],
      [['M'], 'Move to list'],
      [['Del'], 'Delete (to Trash)'],
      [['Esc'], 'Close editor'],
    ],
  },
  {
    title: 'Select several',
    rows: [
      [[modKey, 'Click'], 'Pick or unpick an item'],
      [['Shift', 'Click'], 'Pick a range'],
      [['Shift', '↓'], 'Pick while moving (also Shift ↑)'],
      [[modKey, 'A'], 'Pick everything in view'],
      [['X', 'P', 'M', 'R', 'T', 'Del'], 'Act on all picked items'],
      [['Esc'], 'Clear the selection'],
    ],
  },
  {
    title: 'Quick capture',
    rows: [
      [['Enter'], 'Save and open the details'],
      [['Shift', 'Enter'], 'Save and keep typing the next one'],
      [['#list'], 'Save to a list (creates it)'],
      [['!'], 'Pin (at the end)'],
      [['//'], 'Text after it is the note body (makes a note)'],
      [['-'], 'At the start: make a task'],
      [['Alt', 'N'], 'Switch the item you are typing: task ↔ note'],
      [['@tomorrow 9am'], 'Reminder (also @fri, @20/12 18:00, @in 2h)'],
      [['every sun 9am'], 'Repeating reminder (also daily, every weekday, monthly)'],
      [['tomorrow 9am'], 'Also without @, at the start or end (× on the chip: not a time)'],
      [['Tab'], 'Complete a list name'],
      [['↓'], 'Go to the list below'],
    ],
  },
  {
    title: 'Editor',
    rows: [
      [['/'], 'Menu: headings, lists, toggle, callout, table, image, colours'],
      [['/red', '/h2', '/table'], 'Filter the menu, then Enter'],
      [[modKey, 'B'], 'Bold'],
      [[modKey, 'I'], 'Italic'],
      [[modKey, 'Shift', '9'], 'Checklist'],
      [[modKey, 'Shift', '8'], 'Bulleted list'],
      [[modKey, 'E'], 'Code (several lines: one code block)'],
      [[modKey, 'Alt', 'C'], 'Code block'],
    ],
  },
]

if (isTauri) {
  groups[0]!.rows.push([['Ctrl', 'Shift', 'Space'], 'Quick capture from anywhere in Windows'])
  groups[2]!.rows.push([['Ctrl', 'Tab'], 'Next tab'])
}
</script>

<template>
  <AppModal
    :open="ui.cheatSheetOpen"
    label="Keyboard shortcuts"
    width="max-w-3xl"
    @close="ui.cheatSheetOpen = false"
  >
    <div class="flex items-center justify-between px-6 pt-5">
      <h2 class="text-[19px] font-bold">Keyboard shortcuts</h2>
      <button type="button" class="icon-btn" aria-label="Close" @click="ui.cheatSheetOpen = false">
        <X :size="18" />
      </button>
    </div>
    <div class="grid max-h-[70vh] gap-x-10 gap-y-6 overflow-y-auto px-6 pt-4 pb-6 sm:grid-cols-2">
      <section v-for="g in groups" :key="g.title">
        <h3 class="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">
          {{ g.title }}
        </h3>
        <dl class="space-y-1.5">
          <div v-for="[keys, label] in g.rows" :key="label + keys.join()" class="flex items-center gap-3">
            <dt class="flex min-w-32 shrink-0 gap-1">
              <kbd v-for="k in keys" :key="k" class="kbd">{{ k }}</kbd>
            </dt>
            <dd class="text-[14px] text-ink">{{ label }}</dd>
          </div>
        </dl>
      </section>
    </div>
  </AppModal>
</template>
