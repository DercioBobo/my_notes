<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Check, Copy, Eye, Link, PencilLine, X } from '@lucide/vue'
import AppModal from './AppModal.vue'
import { copyText } from '@/lib/clipboard'
import { shareUrl } from '@/lib/share'
import { useDataStore } from '@/stores/data'
import { useSharesStore } from '@/stores/shares'
import { useUiStore } from '@/stores/ui'

const ui = useUiStore()
const data = useDataStore()
const shares = useSharesStore()

const item = computed(() => (ui.shareFor ? (data.itemById.get(ui.shareFor) ?? null) : null))
const share = computed(() => (item.value ? (shares.byItem.get(item.value.id) ?? null) : null))
const url = computed(() => (share.value ? shareUrl(share.value.token) : ''))

/** What a new link will allow. */
const newCanEdit = ref(false)
const canEdit = computed(() => share.value?.canEdit ?? newCanEdit.value)
const busy = ref(false)
const error = ref<string | null>(null)
const copied = ref(false)

async function run(action: () => Promise<string | null>) {
  busy.value = true
  error.value = null
  try {
    error.value = await action()
  } catch (e) {
    console.error(e)
    error.value = 'Something went wrong. Please try again.'
  } finally {
    busy.value = false
  }
}

watch(
  () => ui.shareFor,
  (id) => {
    if (!id) return
    newCanEdit.value = false
    copied.value = false
    run(() => shares.load(true))
  },
)

function setPermission(edit: boolean) {
  if (edit === canEdit.value) return
  const id = item.value?.id
  if (share.value && id) run(() => shares.setCanEdit(id, edit))
  else newCanEdit.value = edit
}

async function create() {
  const id = item.value?.id
  if (!id) return
  await run(() => shares.create(id, newCanEdit.value))
  if (share.value) await copy()
}

async function copy() {
  copied.value = await copyText(url.value)
  setTimeout(() => (copied.value = false), 2000)
}

async function stop() {
  const id = item.value?.id
  if (!id) return
  await run(() => shares.stop(id))
  if (!error.value) ui.toast('The link no longer works')
}

const close = () => (ui.shareFor = null)

const permissions = [
  { edit: false, label: 'Can view', icon: Eye },
  { edit: true, label: 'Can edit', icon: PencilLine },
]
</script>

<template>
  <AppModal :open="!!item" label="Share" @close="close">
    <div class="p-5">
      <div class="flex items-start gap-2">
        <div class="min-w-0 flex-1">
          <h2 class="text-[17px] font-semibold">Share by link</h2>
          <p class="truncate text-[14px] text-muted">{{ item?.title || 'Untitled' }}</p>
        </div>
        <button type="button" class="icon-btn -mt-1 -mr-1" aria-label="Close" @click="close">
          <X :size="18" />
        </button>
      </div>

      <div
        class="mt-4 flex rounded-xl bg-fill p-1"
        role="radiogroup"
        aria-label="People with the link"
      >
        <button
          v-for="p in permissions"
          :key="p.label"
          type="button"
          role="radio"
          :aria-checked="canEdit === p.edit"
          :disabled="busy"
          class="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[14px] font-medium transition-all"
          :class="
            canEdit === p.edit
              ? 'bg-surface text-ink shadow-sm dark:bg-raised'
              : 'text-muted hover:text-ink'
          "
          @click="setPermission(p.edit)"
        >
          <component :is="p.icon" :size="15" /> {{ p.label }}
        </button>
      </div>
      <p class="mt-2 px-1 text-[13px] text-muted">
        {{
          canEdit
            ? 'Anyone with the link can read and change the title and the note, without an account.'
            : 'Anyone with the link can read this item, without an account.'
        }}
      </p>

      <div v-if="share" class="mt-4 flex gap-2">
        <input
          class="field min-w-0 flex-1 text-muted"
          :value="url"
          readonly
          aria-label="Share link"
          @focus="($event.target as HTMLInputElement).select()"
        />
        <button type="button" class="btn-primary h-10 shrink-0" @click="copy">
          <Check v-if="copied" :size="16" /><Copy v-else :size="16" />
          {{ copied ? 'Copied' : 'Copy' }}
        </button>
      </div>

      <p
        v-if="error"
        class="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger"
        role="alert"
      >
        {{ error }}
      </p>

      <div class="mt-5 flex justify-end gap-2">
        <button v-if="share" type="button" class="btn-danger" :disabled="busy" @click="stop">
          Stop sharing
        </button>
        <button v-else type="button" class="btn-primary" :disabled="busy" @click="create">
          <Link :size="16" /> {{ busy ? 'One moment…' : 'Create link' }}
        </button>
      </div>
    </div>
  </AppModal>
</template>
