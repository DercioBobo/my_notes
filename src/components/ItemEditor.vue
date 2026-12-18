<script setup lang="ts">
import type { ItemRecord } from '@/db/types'

defineProps<{ item: ItemRecord }>()
defineEmits<{ close: [] }>()
</script>

<template>
  <div class="p-6">{{ item.title }}</div>
</template>
