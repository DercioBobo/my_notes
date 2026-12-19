<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Check, ChevronLeft, ChevronRight } from '@lucide/vue'
import { useMenuStore, type MenuEntry } from '@/stores/menu'

const menu = useMenuStore()
const root = ref<HTMLElement | null>(null)
const page = ref<{ title: string; entries: MenuEntry[] } | null>(null)
const pos = ref({ left: 0, top: 0 })

const entries = computed(() => page.value?.entries ?? menu.current?.entries ?? [])

watch(
  () => menu.current,
  async (m) => {
    page.value = null
    if (!m) return
    await place()
  },
)

async function place() {
  const m = menu.current
  if (!m) return
  pos.value = { left: m.x, top: m.y }
  await nextTick()
  const el = root.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const pad = 8
  let left = m.x - r.width // open to the left of the anchor by default
  if (left < pad) left = Math.min(m.x, window.innerWidth - r.width - pad)
  let top = m.y
  if (top + r.height > window.innerHeight - pad) {
    const above = m.anchorTop !== undefined ? m.anchorTop - 4 : m.y - 8
    top = Math.max(pad, above - r.height)
  }
  pos.value = { left: Math.max(pad, left), top }
  ;(el.querySelector('button') as HTMLButtonElement | null)?.focus()
}

async function choose(entry: MenuEntry) {
  if (entry.children) {
    page.value = { title: entry.label, entries: entry.children() }
    await place()
    return
  }
  menu.close()
  entry.run?.()
}

async function back() {
  page.value = null
  await place()
}

function onKey(e: KeyboardEvent) {
  const buttons = [...(root.value?.querySelectorAll('button') ?? [])] as HTMLButtonElement[]
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    buttons[(i + 1) % buttons.length]?.focus()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    buttons[(i - 1 + buttons.length) % buttons.length]?.focus()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    if (page.value) back()
    else menu.close()
  } else if (e.key === 'ArrowLeft' && page.value) {
    back()
  } else if (e.key === 'Tab') {
    e.preventDefault()
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="menu.current"
      class="fixed inset-0 z-50"
      @pointerdown.self="menu.close()"
      @contextmenu.prevent="menu.close()"
    >
      <Transition name="pop" appear>
        <div
          ref="root"
          role="menu"
          class="fixed max-h-[70vh] min-w-52 overflow-y-auto rounded-2xl border border-line bg-raised p-1.5 shadow-xl shadow-black/10"
          :style="{ left: pos.left + 'px', top: pos.top + 'px' }"
          @keydown="onKey"
        >
          <button
            v-if="page"
            type="button"
            role="menuitem"
            class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-semibold text-muted outline-none hover:bg-fill focus-visible:bg-fill"
            @click="back"
          >
            <ChevronLeft :size="16" /> {{ page.title }}
          </button>
          <button
            v-for="entry in entries"
            :key="entry.label"
            type="button"
            role="menuitem"
            class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[14px] outline-none hover:bg-fill focus-visible:bg-fill"
            :class="entry.danger ? 'text-danger' : 'text-ink'"
            @click="choose(entry)"
          >
            <span
              v-if="entry.dot"
              class="ml-0.5 size-3 shrink-0 rounded-full"
              :style="{ background: entry.dot }"
            />
            <component :is="entry.icon" v-else-if="entry.icon" :size="16" class="shrink-0" />
            <span class="flex-1 truncate">{{ entry.label }}</span>
            <Check v-if="entry.checked" :size="15" class="text-accent" />
            <ChevronRight v-if="entry.children" :size="15" class="text-faint" />
            <span v-if="entry.hint" class="text-xs text-faint">{{ entry.hint }}</span>
          </button>
        </div>
      </Transition>
    </div>
  </Teleport>
</template>
