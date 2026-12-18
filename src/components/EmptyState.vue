<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon: Component; title: string; text?: string; color?: string }>()
</script>

<template>
  <div class="row-in flex flex-col items-center px-6 py-16 text-center">
    <span
      class="mb-4 flex size-16 items-center justify-center rounded-full"
      :style="{ background: `color-mix(in srgb, ${color ?? 'var(--accent)'} 14%, transparent)` }"
    >
      <component :is="icon" :size="28" :style="{ color: color ?? 'var(--accent)' }" />
    </span>
    <h2 class="text-[17px] font-semibold text-ink">{{ title }}</h2>
    <p v-if="text" class="mt-1.5 max-w-xs text-[14px] leading-relaxed text-muted">{{ text }}</p>
    <slot />
  </div>
</template>
