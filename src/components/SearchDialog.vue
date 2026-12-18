<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { CircleCheck, FileText, Search } from '@lucide/vue'
import AppModal from './AppModal.vue'
import { INBOX_ID, type ItemRecord } from '@/db/types'
import { highlight, searchItems } from '@/lib/search'
import { snippet } from '@/lib/text'
import { scopeRoute } from '@/lib/routes'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { listColorVar } from '@/composables/useItemActions'

const data = useDataStore()
const ui = useUiStore()
const router = useRouter()

const query = ref('')
const active = ref(0)
const listEl = ref<HTMLElement | null>(null)

const listNameOf = (item: ItemRecord) => data.listName(data.effectiveListId(item))

const results = computed<ItemRecord[]>(() => {
  if (!query.value.trim()) {
    // Nothing typed yet: recently edited items.
    return data.items
      .filter((i) => !i.deletedAt)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8)
  }
  return searchItems(data.items, query.value, listNameOf).map((h) => h.item)
})

watch(results, () => (active.value = 0))
watch(
  () => ui.searchOpen,
  (open) => {
    if (open) {
      query.value = ''
      active.value = 0
    }
  },
)

function colorOf(item: ItemRecord) {
  const id = data.effectiveListId(item)
  const l = id === INBOX_ID ? null : data.listById.get(id)
  return l ? listColorVar(l.color) : 'var(--accent)'
}

/** A short piece of the body around the first match. */
function bodyHint(item: ItemRecord): string {
  if (!item.bodyText) return ''
  const q = query.value.trim().split(/\s+/)[0]?.toLowerCase()
  const text = item.bodyText.replace(/\s+/g, ' ')
  if (!q) return snippet(text, 90)
  const i = text.toLowerCase().indexOf(q)
  if (i < 0) return snippet(text, 90)
  const start = Math.max(0, i - 30)
  return (start > 0 ? '…' : '') + snippet(text.slice(start), 90)
}

function choose(item: ItemRecord | undefined) {
  if (!item) return
  ui.searchOpen = false
  ui.selectedId = item.id
  router.push(scopeRoute({ kind: 'list', id: data.effectiveListId(item) }, item.id))
}

async function move(delta: number) {
  const n = results.value.length
  if (!n) return
  active.value = (active.value + delta + n) % n
  await nextTick()
  listEl.value
    ?.querySelector(`[data-index="${active.value}"]`)
    ?.scrollIntoView({ block: 'nearest' })
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    move(1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    move(-1)
  } else if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault()
    choose(results.value[active.value])
  }
}
</script>

<template>
  <AppModal
    :open="ui.searchOpen"
    label="Search"
    glass
    position="top"
    width="max-w-xl"
    @close="ui.searchOpen = false"
  >
    <div class="flex items-center gap-3 border-b border-line px-5">
      <Search :size="18" class="shrink-0 text-muted" />
      <input
        v-model="query"
        type="search"
        placeholder="Search all items"
        aria-label="Search all items"
        aria-controls="search-results"
        autocomplete="off"
        spellcheck="false"
        class="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        data-search-input
        autofocus
        @keydown="onKeydown"
      />
      <kbd class="kbd">Esc</kbd>
    </div>

    <div ref="listEl" class="max-h-[55vh] overflow-y-auto p-2">
      <p v-if="!query.trim() && results.length" class="px-3 pt-1 pb-2 text-[12px] font-semibold text-muted">
        Recent
      </p>
      <ul id="search-results" role="listbox" aria-label="Search results">
        <li
          v-for="(item, i) in results"
          :key="item.id"
          role="option"
          :aria-selected="i === active"
          :data-index="i"
          class="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2.5"
          :class="i === active ? 'bg-accent-soft' : 'hover:bg-fill'"
          @click="choose(item)"
          @mousemove="active = i"
        >
          <CircleCheck v-if="item.completed" :size="17" class="mt-0.5 shrink-0 text-(--c-green)" />
          <span
            v-else
            class="mt-[5px] size-2.5 shrink-0 rounded-full"
            :style="{ background: colorOf(item) }"
          />
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5">
              <span class="truncate text-[15px]" :class="item.completed ? 'text-muted' : 'text-ink'">
                <template v-for="(part, pi) in highlight(item.title || 'Untitled', query)" :key="pi">
                  <mark v-if="part.match" class="rounded bg-accent-soft text-inherit">{{
                    part.text
                  }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <FileText v-if="item.bodyText" :size="12" class="shrink-0 text-faint" />
            </div>
            <p v-if="bodyHint(item)" class="mt-0.5 truncate text-[13px] text-muted">
              <template v-for="(part, pi) in highlight(bodyHint(item), query)" :key="pi">
                <mark v-if="part.match" class="rounded bg-accent-soft text-inherit">{{
                  part.text
                }}</mark>
                <template v-else>{{ part.text }}</template>
              </template>
            </p>
          </div>
          <span class="shrink-0 pt-0.5 text-[12px] text-muted">{{ listNameOf(item) }}</span>
        </li>
      </ul>
      <p v-if="query.trim() && !results.length" class="px-3 py-10 text-center text-[14px] text-muted">
        No items match “{{ query.trim() }}”.
      </p>
      <p v-if="!query.trim() && !results.length" class="px-3 py-10 text-center text-[14px] text-muted">
        Nothing to search yet.
      </p>
    </div>
  </AppModal>
</template>
