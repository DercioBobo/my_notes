<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { BellOff, Repeat as RepeatIcon } from '@lucide/vue'
import { formatWhen, fromLocalInput, reminderPresets, toLocalInput } from '@/lib/when'
import { REPEAT_CHOICES, ruleFor, type Repeat, type RepeatEvery } from '@/lib/repeat'

const props = defineProps<{
  remindAt: number | null
  /** Shown with a Repeat choice (one item; not for several at once). */
  repeat?: Repeat | null
  withRepeat?: boolean
}>()
/** `repeat` is undefined without the Repeat choice: a repeating reminder keeps repeating. */
const emit = defineEmits<{ set: [at: number | null, repeat?: Repeat | null]; close: [] }>()

const every = ref<RepeatEvery | ''>(props.repeat?.every ?? '')

/** The rule for a reminder at `at`: kept as it was when nothing changed. */
function ruleAt(at: number): Repeat | null {
  if (!every.value) return null
  if (props.repeat && every.value === props.repeat.every && at === props.remindAt) {
    return props.repeat
  }
  return ruleFor(every.value, at)
}

const presets = computed(() => reminderPresets())
const defaultValue = () => {
  if (props.remindAt !== null) return props.remindAt
  return presets.value.find((p) => p.label === 'Tomorrow')?.at ?? Date.now() + 3600_000
}
const value = ref(toLocalInput(defaultValue()))
const picked = computed(() => fromLocalInput(value.value))
const inputEl = ref<HTMLInputElement | null>(null)

function choose(at: number | null) {
  if (props.withRepeat) emit('set', at, at === null ? null : ruleAt(at))
  else emit('set', at)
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
    <label v-if="withRepeat" class="mt-2 flex items-center gap-2 px-2.5">
      <RepeatIcon :size="14" class="shrink-0 text-muted" aria-hidden="true" />
      <span class="text-[13px] text-muted">Repeat</span>
      <select
        v-model="every"
        class="h-8 min-w-0 flex-1 rounded-lg bg-fill px-2 text-[13px] text-ink outline-none focus:ring-2 focus:ring-accent/30"
        aria-label="Repeat"
        data-repeat-select
      >
        <option value="">Never</option>
        <option v-for="c in REPEAT_CHOICES" :key="c.every" :value="c.every">{{ c.label }}</option>
      </select>
    </label>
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
