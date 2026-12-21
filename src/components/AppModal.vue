<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(
  defineProps<{
    open: boolean
    label: string
    /** Glass panel (search) instead of a flat one. */
    glass?: boolean
    position?: 'center' | 'top'
    width?: string
  }>(),
  { glass: false, position: 'center', width: 'max-w-md' },
)
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
const ui = useUiStore()
let returnFocus: HTMLElement | null = null
let counted = false

function setCounted(on: boolean) {
  if (on === counted) return
  counted = on
  ui.openModals += on ? 1 : -1
}

watch(
  () => props.open,
  async (open) => {
    setCounted(open)
    if (open) document.addEventListener('keydown', onStrayKey)
    else document.removeEventListener('keydown', onStrayKey)
    if (open) {
      returnFocus = document.activeElement as HTMLElement | null
      await nextTick()
      const target =
        panel.value?.querySelector<HTMLElement>('[autofocus], input, textarea') ?? panel.value
      target?.focus()
    } else {
      returnFocus?.focus?.()
      returnFocus = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  setCounted(false)
  document.removeEventListener('keydown', onStrayKey)
})

/** Focus fell out of the dialog (the button it was on went away): Esc and Tab still work. */
function onStrayKey(e: KeyboardEvent) {
  if (document.activeElement === document.body) onKeydown(e)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('close')
  } else if (e.key === 'Tab') {
    // Keep focus inside the dialog.
    const nodes = [
      ...(panel.value?.querySelectorAll<HTMLElement>(
        'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])',
      ) ?? []),
    ].filter((n) => !n.hasAttribute('disabled'))
    if (!nodes.length) return
    const first = nodes[0] as HTMLElement
    const last = nodes[nodes.length - 1] as HTMLElement
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (
      document.activeElement === document.body ||
      (!e.shiftKey && document.activeElement === last)
    ) {
      e.preventDefault()
      first.focus()
    }
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex justify-center bg-black/25 px-4 dark:bg-black/50"
        :class="position === 'top' ? 'items-start pt-[12vh]' : 'items-center'"
        @pointerdown.self="emit('close')"
        @keydown="onKeydown"
      >
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="label"
          tabindex="-1"
          class="pop-in w-full rounded-3xl outline-none"
          :class="[width, glass ? 'glass' : 'border border-line bg-raised shadow-2xl']"
        >
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.pop-in {
  animation: pop-in 0.24s var(--ease-ios);
}
@keyframes pop-in {
  from {
    opacity: 0;
    transform: scale(0.96) translateY(-4px);
  }
}
</style>
