<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { BellOff } from '@lucide/vue'
import { formatWhen, fromLocalInput, reminderPresets, toLocalInput } from '@/lib/when'

const props = defineProps<{ remindAt: number | null }>()
const emit = defineEmits<{ set: [at: number | null]; close: [] }>()

const presets = computed(() => reminderPresets())
const defaultValue = () => {
  if (props.remindAt !== null) return props.remindAt
  return presets.value.find((p) => p.label === 'Tomorrow')?.at ?? Date.now() + 3600_000
}
const value = ref(toLocalInput(defaultValue()))
const picked = computed(() => fromLocalInput(value.value))
const inputEl = ref<HTMLInputElement | null>(null)

function choose(at: number | null) {
  emit('set', at)
  emit('close')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
  } else if (e.key === 'Enter' && picked.value !== null) {
    e.preventDefault()
    choose(picked.value)
  }
}

onMounted(() => nextTick(() => inputEl.value?.focus()))
</script>

<template>
  <div
    class="glass w-[min(92vw,320px)] rounded-2xl p-2 text-[14px] shadow-xl"
    role="dialog"
    aria-label="Reminder"
    @keydown="onKey"
  >
    <ul class="mb-2">
      <li v-for="p in presets" :key="p.label">
        <button
          type="button"
          class="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-ink hover:bg-fill"
          @click="choose(p.at)"
        >
          <span>{{ p.label }}</span>
          <span class="text-[12px] text-muted">{{ formatWhen(p.at) }}</span>
        </button>
      </li>
    </ul>
    <label class="block px-2.5 pb-1 text-[12px] font-medium text-muted" for="reminder-at"
      >Date and time</label
    >
    <div class="flex items-center gap-2 px-1.5">
      <input
        id="reminder-at"
        ref="inputEl"
        v-model="value"
        type="datetime-local"
        class="h-9 min-w-0 flex-1 rounded-lg bg-fill px-2 text-ink outline-none focus:ring-2 focus:ring-accent/30"
      />
      <button
        type="button"
        class="btn-primary h-9 px-3 text-[13px]"
        :disabled="picked === null"
        @click="picked !== null && choose(picked)"
      >
        Set
      </button>
    </div>
    <button
      v-if="remindAt !== null"
      type="button"
      class="mt-2 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-danger hover:bg-fill"
      @click="choose(null)"
    >
      <BellOff :size="15" /> Remove reminder
    </button>
  </div>
</template>
