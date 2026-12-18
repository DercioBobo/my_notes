<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppSidebar from '@/components/AppSidebar.vue'
import ContextMenu from '@/components/ContextMenu.vue'
import ToastHost from '@/components/ToastHost.vue'
import SearchDialog from '@/components/SearchDialog.vue'
import CheatSheet from '@/components/CheatSheet.vue'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { purgeExpiredTrash } from '@/db/repo'
import { useGlobalShortcuts } from '@/composables/useGlobalShortcuts'

const data = useDataStore()
const ui = useUiStore()
const route = useRoute()
useGlobalShortcuts()

onMounted(() => {
  data.start()
  // Items older than 30 days in the Trash are deleted for ever.
  purgeExpiredTrash()
  setInterval(() => purgeExpiredTrash(), 60 * 60 * 1000)
})

watch(
  () => route.fullPath,
  () => (ui.sidebarOpen = false),
)
</script>

<template>
  <div class="flex h-full overflow-hidden">
    <!-- Sidebar: floating glass panel on larger screens -->
    <aside class="hidden w-[280px] shrink-0 p-2 pr-0 md:block">
      <div class="glass h-full overflow-hidden rounded-[22px]">
        <AppSidebar />
      </div>
    </aside>

    <!-- Sidebar: drawer on phones -->
    <Transition name="fade">
      <div
        v-if="ui.sidebarOpen"
        class="fixed inset-0 z-40 bg-black/25 md:hidden"
        aria-hidden="true"
        @click="ui.sidebarOpen = false"
      />
    </Transition>
    <Transition name="drawer">
      <aside
        v-if="ui.sidebarOpen"
        class="glass fixed inset-y-0 left-0 z-50 w-[86%] max-w-[320px] rounded-r-[26px] pt-[env(safe-area-inset-top)] md:hidden"
      >
        <AppSidebar />
      </aside>
    </Transition>

    <main class="min-w-0 flex-1 md:p-2">
      <div class="h-full overflow-hidden bg-surface md:rounded-[22px] md:border md:border-line">
        <RouterView />
      </div>
    </main>

    <SearchDialog />
    <CheatSheet />
    <ContextMenu />
    <ToastHost />
  </div>
</template>

<style>
.drawer-enter-active,
.drawer-leave-active {
  transition: transform 0.32s var(--ease-ios);
}
.drawer-enter-from,
.drawer-leave-to {
  transform: translateX(-100%);
}
</style>
