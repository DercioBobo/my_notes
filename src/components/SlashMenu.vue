<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { SlashItem } from '@/lib/slashCommands'

// The editor passes all its suggestion props; only these three are used.
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  items: SlashItem[]
  query: string
  command: (item: SlashItem) => void
}>()

const active = ref(0)
const listEl = ref<HTMLElement | null>(null)

watch(
  () => props.items,
  () => (active.value = 0),
)

/** Group headings only when nothing is typed yet; filtered results are best-first. */
const rows = computed(() =>
  props.items.map((item, i) => ({
    item,
    i,
    heading:
      !props.query && (i === 0 || props.items[i - 1]!.group !== item.group) ? item.group : '',
  })),
)

function choose(i: number) {
  const item = props.items[i]
  if (item) props.command(item)
}

async function move(by: number) {
  const n = props.items.length
  if (!n) return
  active.value = (active.value + by + n) % n
  await nextTick()
  listEl.value
    ?.querySelector<HTMLElement>(`[data-index="${active.value}"]`)
    ?.scrollIntoView({ block: 'nearest' })
}

/** Called by the editor for keys typed while the menu is open. */
function onKeyDown(e: KeyboardEvent): boolean {
  if (!props.items.length) return false
  if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
    move(1)
    return true
  }
  if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
    move(-1)
    return true
  }
  if (e.key === 'Enter') {
    choose(active.value)
    return true
  }
  return false
}

defineExpose({ onKeyDown })
</script>

<template>
  <div
    class="slash-menu z-50 w-[272px] max-w-[calc(100vw-16px)] overflow-hidden rounded-2xl border border-line bg-raised shadow-xl"
  >
    <div
      ref="listEl"
      class="max-h-[min(340px,45vh)] overflow-y-auto p-1.5"
      role="listbox"
      aria-label="Insert block"
    >
      <template v-for="row in rows" :key="row.item.id">
        <div
          v-if="row.heading"
          class="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase"
          role="presentation"
        >
          {{ row.heading }}
        </div>
        <button
          type="button"
          role="option"
          :data-index="row.i"
          :aria-selected="row.i === active"
          class="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[14px] text-ink"
          :class="row.i === active ? 'bg-fill' : ''"
          @mousedown.prevent
          @mousemove="active = row.i"
          @click="choose(row.i)"
        >
          <span
            class="flex size-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted"
            aria-hidden="true"
          >
            <component :is="row.item.icon" v-if="row.item.icon" :size="15" />
            <span v-else-if="row.item.emoji" class="text-[14px] leading-none">{{
              row.item.emoji
            }}</span>
            <span
              v-else-if="row.item.swatch"
              class="flex size-5 items-center justify-center rounded-md text-[13px] font-semibold"
              :style="{ color: row.item.swatch.text, background: row.item.swatch.bg }"
              >A</span
            >
          </span>
          <span class="min-w-0 flex-1 truncate">{{ row.item.title }}</span>
          <span v-if="row.item.hint" class="shrink-0 font-mono text-[11px] text-faint">{{
            row.item.hint
          }}</span>
        </button>
      </template>
      <p v-if="!items.length" class="px-2 py-2 text-[13px] text-muted">No matches</p>
    </div>
  </div>
</template>
