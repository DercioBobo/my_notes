<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { CircleCheck, Plus, StickyNote, X } from '@lucide/vue'
import { useDataStore } from '@/stores/data'
import { useTabsStore } from '@/stores/tabs'

defineProps<{ activeId: string }>()
const emit = defineEmits<{ go: [id: string]; close: [id: string]; new: [] }>()

const data = useDataStore()
const tabs = useTabsStore()
const root = ref<HTMLElement | null>(null)

const items = computed(() =>
  tabs.ids.map((id) => data.itemById.get(id)).filter((i) => i !== undefined),
)

watch(
  () => [tabs.active, tabs.ids.length],
  async () => {
    await nextTick()
    root.value?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  },
  { immediate: true },
)
</script>

<template>
  <nav
    class="flex shrink-0 items-center gap-1 border-b border-line bg-fill/50 px-2 py-1.5"
    aria-label="Open items"
  >
    <ul ref="root" class="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
      <li
        v-for="item in items"
        :key="item.id"
        class="group/tab flex h-8 max-w-44 min-w-24 flex-1 items-center rounded-lg pr-1 transition-colors"
        :class="
          item.id === activeId ? 'bg-surface text-ink shadow-sm dark:bg-raised' : 'text-muted hover:bg-fill'
        "
        @mousedown.middle.prevent
        @auxclick.middle.prevent="emit('close', item.id)"
      >
        <button
          type="button"
          class="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-2 text-left text-[13px] font-medium"
          :title="item.title || 'Untitled'"
          :aria-current="item.id === activeId ? 'page' : undefined"
          @click="emit('go', item.id)"
        >
          <StickyNote v-if="item.kind === 'note'" :size="13" class="shrink-0" />
          <CircleCheck v-else :size="13" class="shrink-0" />
          <span class="truncate">{{ item.title || 'Untitled' }}</span>
        </button>
        <button
          type="button"
          class="flex size-5 shrink-0 items-center justify-center rounded-md hover:bg-fill focus-visible:opacity-100"
          :class="item.id === activeId ? '' : 'opacity-0 group-hover/tab:opacity-100'"
          :aria-label="`Close tab ${item.title || 'Untitled'}`"
          @click="emit('close', item.id)"
        >
          <X :size="13" />
        </button>
      </li>
    </ul>
    <button
      type="button"
      class="icon-btn size-8"
      aria-label="New item in a new tab"
      title="New item in a new tab"
      @click="emit('new')"
    >
      <Plus :size="16" />
    </button>
  </nav>
</template>
