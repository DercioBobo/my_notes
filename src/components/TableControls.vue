<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  Grip,
  GripVertical,
  Heading,
  Plus,
  Trash2,
} from '@lucide/vue'
import { useMenuStore, type MenuEntry } from '@/stores/menu'

/**
 * Controls on the table itself: a handle above the current column and one left of the current
 * row (each opens a menu), and "+" bars under and beside the table to add a row or a column.
 * The current cell is the one under the mouse, or else the one with the cursor (phones).
 * Column edges are dragged to resize (TableKit's own resizing, see lib/editor.ts).
 */
const props = defineProps<{ editor: Editor }>()
const menu = useMenuStore()
const root = ref<HTMLElement | null>(null)

interface Box {
  top: number
  left: number
  width: number
  height: number
}
const table = ref<Box | null>(null)
const row = ref<Box | null>(null)
const col = ref<Box | null>(null)

let hovered: HTMLTableCellElement | null = null
let current: HTMLTableCellElement | null = null
let hideTimer: ReturnType<typeof setTimeout> | undefined

const view = () => props.editor.view

/** The cell with the cursor, if any. */
function selectionCell(): HTMLTableCellElement | null {
  if (!props.editor.isActive('table')) return null
  const { from } = props.editor.state.selection
  const at = view().domAtPos(from)
  const el = at.node instanceof Element ? at.node : at.node.parentElement
  return (el?.closest('td, th') as HTMLTableCellElement | null) ?? null
}

function rel(r: DOMRect, base: DOMRect): Box {
  return { top: r.top - base.top, left: r.left - base.left, width: r.width, height: r.height }
}

function update() {
  const cell = hovered?.isConnected ? hovered : selectionCell()
  const tableEl = cell?.closest('table')
  if (!cell || !tableEl || !root.value || !props.editor.isEditable) {
    current = null
    table.value = row.value = col.value = null
    return
  }
  current = cell
  const base = root.value.getBoundingClientRect()
  const wrapper = (tableEl.closest('.tableWrapper') ?? tableEl).getBoundingClientRect()
  const t = tableEl.getBoundingClientRect()
  // A wide table scrolls sideways inside its wrapper: only its visible part counts.
  const left = Math.max(t.left, wrapper.left)
  const right = Math.min(t.right, wrapper.right)
  table.value = {
    top: t.top - base.top,
    left: left - base.left,
    width: right - left,
    height: t.height,
  }
  row.value = rel((cell.parentElement as HTMLElement).getBoundingClientRect(), base)
  const c = cell.getBoundingClientRect()
  col.value = c.right < wrapper.left || c.left > wrapper.right ? null : rel(c, base)
}

// ------------------------------------------------------------ following the mouse
function onPointerMove(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  const cell = (e.target as Element | null)?.closest?.('td, th') as HTMLTableCellElement | null
  if (cell && view().dom.contains(cell)) {
    clearTimeout(hideTimer)
    if (cell !== hovered) {
      hovered = cell
      update()
    }
  } else if (hovered && !root.value?.contains(e.target as Node)) {
    // Leaving the table: wait a moment, so the handles outside it can be reached.
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      hovered = null
      update()
    }, 400)
  }
}
const keep = () => clearTimeout(hideTimer)

// ------------------------------------------------------------ actions
/** Puts the cursor in a cell, then runs a table command there. */
function inCell(
  cell: HTMLTableCellElement | null | undefined,
  run: (c: ReturnType<Editor['chain']>) => ReturnType<Editor['chain']>,
) {
  if (!cell) return
  const pos = view().posAtDOM(cell, 0)
  run(
    props.editor
      .chain()
      .focus()
      .setTextSelection(pos + 1),
  ).run()
}

/** Cursor to the start of a cell (after adding a row or column). */
async function goTo(find: () => HTMLTableCellElement | null | undefined) {
  await nextTick()
  const cell = find()
  if (cell)
    props.editor
      .chain()
      .focus()
      .setTextSelection(view().posAtDOM(cell, 0) + 1)
      .run()
}

function addRow() {
  const t = current?.closest('table')
  const rows = t?.rows
  if (!t || !rows?.length) return
  const last = rows[rows.length - 1]!
  inCell(last.cells[0], (c) => c.addRowAfter())
  goTo(() => t.rows[t.rows.length - 1]?.cells[0])
}

function addColumn() {
  const t = current?.closest('table')
  const first = t?.rows[0]
  if (!t || !first) return
  inCell(first.cells[first.cells.length - 1], (c) => c.addColumnAfter())
  goTo(() => t.rows[0]?.cells[t.rows[0]!.cells.length - 1])
}

function rowMenu(e: MouseEvent) {
  const cell = current
  if (!cell) return
  const isFirst = (cell.parentElement as HTMLTableRowElement).rowIndex === 0
  const entries: MenuEntry[] = [
    {
      label: 'Add row above',
      icon: ArrowUpToLine,
      run: () => inCell(cell, (c) => c.addRowBefore()),
    },
    {
      label: 'Add row below',
      icon: ArrowDownToLine,
      run: () => inCell(cell, (c) => c.addRowAfter()),
    },
    ...(isFirst
      ? [
          {
            label: 'Header row on/off',
            icon: Heading,
            run: () => inCell(cell, (c) => c.toggleHeaderRow()),
          },
        ]
      : []),
    {
      label: 'Delete row',
      icon: Trash2,
      danger: true,
      run: () => inCell(cell, (c) => c.deleteRow()),
    },
    {
      label: 'Delete table',
      icon: Trash2,
      danger: true,
      run: () => inCell(cell, (c) => c.deleteTable()),
    },
  ]
  menu.openAt(e.currentTarget as HTMLElement, entries)
}

function colMenu(e: MouseEvent) {
  const cell = current
  if (!cell) return
  const entries: MenuEntry[] = [
    {
      label: 'Add column left',
      icon: ArrowLeftToLine,
      run: () => inCell(cell, (c) => c.addColumnBefore()),
    },
    {
      label: 'Add column right',
      icon: ArrowRightToLine,
      run: () => inCell(cell, (c) => c.addColumnAfter()),
    },
    {
      label: 'Delete column',
      icon: Trash2,
      danger: true,
      run: () => inCell(cell, (c) => c.deleteColumn()),
    },
    {
      label: 'Delete table',
      icon: Trash2,
      danger: true,
      run: () => inCell(cell, (c) => c.deleteTable()),
    },
  ]
  menu.openAt(e.currentTarget as HTMLElement, entries)
}

// ------------------------------------------------------------ keeping up
const onTransaction = () => nextTick(update)
let observer: ResizeObserver | undefined
onMounted(() => {
  props.editor.on('transaction', onTransaction)
  document.addEventListener('pointermove', onPointerMove)
  // Sideways scrolling of a wide table, and resizing of anything.
  view().dom.addEventListener('scroll', update, true)
  window.addEventListener('resize', update)
  observer = new ResizeObserver(() => update())
  observer.observe(view().dom)
  update()
})
onBeforeUnmount(() => {
  props.editor.off('transaction', onTransaction)
  document.removeEventListener('pointermove', onPointerMove)
  view().dom.removeEventListener('scroll', update, true)
  window.removeEventListener('resize', update)
  observer?.disconnect()
  clearTimeout(hideTimer)
})
</script>

<template>
  <div ref="root" class="pointer-events-none absolute inset-0" data-table-controls>
    <template v-if="table">
      <button
        v-if="col"
        type="button"
        class="table-handle absolute flex h-3.5 items-center justify-center"
        :style="{
          top: `${table.top - 16}px`,
          left: `${col.left + col.width / 2 - 14}px`,
          width: '28px',
        }"
        aria-label="Column options"
        title="Column options"
        data-table-col-handle
        @pointerenter="keep"
        @mousedown.prevent
        @click="colMenu"
      >
        <Grip :size="12" />
      </button>
      <button
        v-if="row"
        type="button"
        class="table-handle absolute flex w-3.5 items-center justify-center"
        :style="{
          top: `${row.top + row.height / 2 - 14}px`,
          left: `${table.left - 17}px`,
          height: '28px',
        }"
        aria-label="Row options"
        title="Row options"
        data-table-row-handle
        @pointerenter="keep"
        @mousedown.prevent
        @click="rowMenu"
      >
        <GripVertical :size="12" />
      </button>
      <button
        type="button"
        class="table-add absolute flex h-5 items-center justify-center"
        :style="{
          top: `${table.top + table.height + 3}px`,
          left: `${table.left}px`,
          width: `${table.width}px`,
        }"
        aria-label="Add row"
        title="Add row"
        data-table-add-row
        @pointerenter="keep"
        @mousedown.prevent
        @click="addRow"
      >
        <Plus :size="13" />
      </button>
      <button
        type="button"
        class="table-add absolute flex w-5 items-center justify-center"
        :style="{
          top: `${table.top}px`,
          left: `${table.left + table.width + 3}px`,
          height: `${table.height}px`,
        }"
        aria-label="Add column"
        title="Add column"
        data-table-add-col
        @pointerenter="keep"
        @mousedown.prevent
        @click="addColumn"
      >
        <Plus :size="13" />
      </button>
    </template>
  </div>
</template>
