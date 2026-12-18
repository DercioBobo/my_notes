<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check } from '@lucide/vue'
import AppModal from './AppModal.vue'
import { LIST_COLORS, type ListColor, type ListRecord } from '@/db/types'
import { createList, updateList } from '@/db/repo'
import { normalizeName } from '@/lib/text'
import { useDataStore } from '@/stores/data'
import { listColorVar } from '@/composables/useItemActions'

const props = defineProps<{ open: boolean; list: ListRecord | null }>()
const emit = defineEmits<{ close: []; saved: [id: string] }>()

const data = useDataStore()
const name = ref('')
const color = ref<ListColor>('blue')

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.list?.name ?? ''
    color.value = props.list?.color ?? LIST_COLORS[data.lists.length % LIST_COLORS.length]!
  },
)

const duplicate = computed(() => {
  const key = normalizeName(name.value)
  if (!key) return false
  if (key === 'inbox') return true
  return data.lists.some((l) => l.id !== props.list?.id && normalizeName(l.name) === key)
})
const canSave = computed(() => !!name.value.trim() && !duplicate.value)

async function save() {
  if (!canSave.value) return
  if (props.list) {
    await updateList(props.list.id, { name: name.value.trim(), color: color.value })
    emit('saved', props.list.id)
  } else {
    const list = await createList(name.value.trim(), color.value)
    emit('saved', list.id)
  }
  emit('close')
}
</script>

<template>
  <AppModal :open="open" :label="list ? 'Edit list' : 'New list'" @close="emit('close')">
    <form class="p-5" @submit.prevent="save">
      <div class="mb-5 flex flex-col items-center gap-3">
        <span
          class="flex size-14 items-center justify-center rounded-full text-2xl font-semibold text-white shadow-sm transition-colors"
          :style="{ background: listColorVar(color) }"
          aria-hidden="true"
          >{{ (name.trim()[0] ?? '•').toUpperCase() }}</span
        >
        <h2 class="text-[17px] font-semibold">{{ list ? 'Edit list' : 'New list' }}</h2>
      </div>
      <label class="sr-only" for="list-name">List name</label>
      <input
        id="list-name"
        v-model="name"
        class="field text-center text-[17px] font-medium"
        placeholder="List name"
        maxlength="60"
        autocomplete="off"
        autofocus
      />
      <p v-if="duplicate" class="mt-2 text-center text-[13px] text-danger">
        A list with this name already exists.
      </p>
      <fieldset class="mt-5">
        <legend class="sr-only">Colour</legend>
        <div class="flex flex-wrap justify-center gap-2.5">
          <label
            v-for="c in LIST_COLORS"
            :key="c"
            class="relative flex size-8 cursor-pointer items-center justify-center rounded-full transition-transform hover:scale-110 has-focus-visible:ring-2 has-focus-visible:ring-accent has-focus-visible:ring-offset-2"
            :style="{ background: listColorVar(c) }"
            :title="c"
          >
            <input v-model="color" type="radio" name="list-color" :value="c" class="sr-only" />
            <span class="sr-only">{{ c }}</span>
            <Check v-if="color === c" :size="16" class="text-white" stroke-width="3" />
          </label>
        </div>
      </fieldset>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="btn-plain" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn-primary" :disabled="!canSave">
          {{ list ? 'Save' : 'Create' }}
        </button>
      </div>
    </form>
  </AppModal>
</template>
