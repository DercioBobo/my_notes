<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import AppSidebar from '@/components/AppSidebar.vue'
import ContextMenu from '@/components/ContextMenu.vue'
import ToastHost from '@/components/ToastHost.vue'
import SearchDialog from '@/components/SearchDialog.vue'
import CheatSheet from '@/components/CheatSheet.vue'
import { useDataStore } from '@/stores/data'
import { useUiStore } from '@/stores/ui'
import { useSettingsStore } from '@/stores/settings'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { purgeExpiredTrash, setReminder } from '@/db/repo'
import { formatWhen } from '@/lib/when'
import { syncEngine } from '@/sync/engine'
import { supabaseConfigured } from '@/sync/supabase'
import { useGlobalShortcuts } from '@/composables/useGlobalShortcuts'
import { useReminders } from '@/composables/useReminders'
import { useAppUpdate } from '@/composables/useAppUpdate'
import { refreshPush } from '@/lib/push'
import { useSharesStore } from '@/stores/shares'

const data = useDataStore()
const ui = useUiStore()
const settings = useSettingsStore()
const auth = useAuthStore()
const sync = useSyncStore()
const route = useRoute()
const router = useRouter()
useGlobalShortcuts()
useReminders()
useAppUpdate()

sync.enabled = supabaseConfigured

onMounted(() => {
  data.start()
  // A tapped reminder notification (pushed while the app was closed) opens its item.
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent) => {
    const msg = e.data as { type?: string; url?: string; itemId?: string; at?: number } | null
    if (msg?.type === 'open-url' && msg.url?.startsWith('/')) router.push(msg.url)
    // A snooze button on a notification: the server may have done it too (same time).
    if (msg?.type === 'snooze' && msg.itemId && typeof msg.at === 'number') {
      const at = msg.at
      setReminder(msg.itemId, at).then(() => useUiStore().toast(`Snoozed until ${formatWhen(at)}`))
    }
  })
  // Links made or stopped on another device.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && auth.session) useSharesStore().load(true)
  })
  // Items older than 30 days in the Trash are deleted for ever.
  purgeExpiredTrash()
  setInterval(() => purgeExpiredTrash(), 60 * 60 * 1000)
})

// Start syncing once there is a valid session; restart when the user changes.
watch(
  () => auth.session?.user.id ?? null,
  (id, oldId) => {
    if (!supabaseConfigured) return
    if (!id) return // keep local data usable; sync waits for a new sign-in
    if (oldId && oldId !== id) syncEngine.restart()
    else syncEngine.start()
    refreshPush()
    // Rows show which items have a share link.
    useSharesStore().load(true)
  },
  { immediate: true },
)

watch(
  () => route.fullPath,
  () => {
    ui.sidebarOpen = false
    ui.addSheetOpen = false
  },
)
</script>

<template>
  <RouterView v-if="route.meta.public" />
  <div v-else class="flex h-full overflow-hidden">
    <!-- Sidebar: floating glass panel on larger screens -->
    <aside v-if="!settings.sidebarHidden" class="hidden w-[280px] shrink-0 p-2 pr-0 md:block">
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
  </div>
  <ToastHost />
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
