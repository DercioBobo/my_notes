<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ checked: boolean; color?: string; label: string }>()
defineEmits<{ toggle: [] }>()

// Only animate when the box is ticked by the user, not for rows that load already done.
const animate = ref(false)
watch(
  () => props.checked,
  (v) => (animate.value = v),
)
</script>

<template>
  <button
    type="button"
    role="checkbox"
    :aria-checked="checked"
    :aria-label="label"
    class="group/check relative flex size-7 shrink-0 items-center justify-center rounded-full outline-none"
    data-no-drag
    @click.stop="$emit('toggle')"
  >
    <span
      class="flex size-[22px] items-center justify-center rounded-full border-[1.5px] transition-colors duration-200"
      :class="[
        checked ? '' : 'border-faint group-hover/check:border-muted',
        animate ? 'is-animating' : '',
      ]"
      :style="
        checked
          ? { background: color ?? 'var(--accent)', borderColor: color ?? 'var(--accent)' }
          : {}
      "
    >
      <svg v-if="checked" viewBox="0 0 16 16" class="size-3.5" aria-hidden="true">
        <path
          class="check-path"
          d="M3.8 8.4l2.6 2.6 5.4-5.8"
          fill="none"
          stroke="white"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  </button>
</template>

<style scoped>
.is-animating {
  animation: check-pop 0.32s var(--ease-ios);
}
.is-animating .check-path {
  stroke-dasharray: 16;
  stroke-dashoffset: 16;
  animation: check-draw 0.28s 0.06s ease-out forwards;
}
@keyframes check-pop {
  0% {
    transform: scale(0.8);
  }
  55% {
    transform: scale(1.12);
  }
  100% {
    transform: scale(1);
  }
}
@keyframes check-draw {
  to {
    stroke-dashoffset: 0;
  }
}
</style>
