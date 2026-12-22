<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  Bell,
  BellRing,
  ChevronLeft,
  Cloud,
  CloudOff,
  Download,
  Keyboard,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  PanelLeftOpen,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Upload,
} from '@lucide/vue'
import { db } from '@/db/db'
import { backupFileName, exportAll, importBackup } from '@/db/backup'
import { isTauri, modKey } from '@/lib/platform'
import {
  appVersion,
  canUpdate,
  checkForUpdate,
  installAndRestart,
  updateState,
} from '@/lib/appUpdate'
import {
  notifyPermission,
  requestNotifyPermission,
  showNotification,
  type NotifyPermission,
} from '@/lib/notify'
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push'
import { relativeTime } from '@/lib/time'
import { resetSyncState } from '@/sync/core'
import { syncEngine } from '@/sync/engine'
import { supabaseConfigured } from '@/sync/supabase'
import { checkNewPassword, useAuthStore } from '@/stores/auth'
import NewPasswordFields from '@/components/NewPasswordFields.vue'
import { useDataStore } from '@/stores/data'
import { useSettingsStore, type Theme } from '@/stores/settings'
import { useSyncStore } from '@/stores/sync'
import { useUiStore } from '@/stores/ui'

const settings = useSettingsStore()
const sync = useSyncStore()
const auth = useAuthStore()
const data = useDataStore()
const ui = useUiStore()
const router = useRouter()

const themes: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: 'system', label: 'System', icon: Monitor },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
]

const totals = computed(() => ({
  items: data.items.filter((i) => !i.deletedAt).length,
  lists: data.lists.length + 1,
}))

// ------------------------------------------------------------ sync
const lastSynced = computed(() => (sync.lastSyncedAt ? relativeTime(sync.lastSyncedAt) : 'Not yet'))

async function syncNow() {
  await syncEngine.syncNow()
  if (sync.error) ui.toast(sync.error)
  else if (sync.online) ui.toast('Synced')
}

async function signOut() {
  if (sync.online && auth.session) await syncEngine.syncNow()
  const pending = data.pendingCount
  const msg = pending
    ? `${pending} change${pending === 1 ? ' is' : 's are'} not synced yet and will be lost. Sign out anyway?`
    : 'Sign out? Your notes will be removed from this device. They stay safe in your account.'
  if (!window.confirm(msg)) return
  syncEngine.stop()
  await auth.signOut()
  await db.transaction('rw', db.lists, db.items, db.meta, async () => {
    await db.lists.clear()
    await db.items.clear()
    await db.meta.clear()
  })
  await resetSyncState()
  localStorage.removeItem('my-notes:last-sync')
  sync.lastSyncedAt = null
  router.replace('/login')
}

// ------------------------------------------------------------ password
const pwOpen = ref(false)
const pwCurrent = ref('')
const pwNew = ref('')
const pwRepeat = ref('')
const pwError = ref<string | null>(null)
const pwBusy = ref(false)
const pwInfo = ref<string | null>(null)

function closePassword() {
  pwOpen.value = false
  pwCurrent.value = pwNew.value = pwRepeat.value = ''
  pwError.value = pwInfo.value = null
}

async function sendResetLink() {
  if (pwBusy.value) return
  pwBusy.value = true
  pwError.value = await auth.requestPasswordReset(auth.email)
  pwBusy.value = false
  if (!pwError.value) {
    pwInfo.value = `A reset link was sent to ${auth.email}. Open it (in a browser) to choose a new password. It works once, for 1 hour.`
  }
}

async function savePassword() {
  if (pwBusy.value) return
  pwError.value = checkNewPassword(pwNew.value, pwRepeat.value)
  if (pwError.value) return
  pwBusy.value = true
  pwError.value = await auth.changePassword(pwCurrent.value, pwNew.value)
  pwBusy.value = false
  if (!pwError.value) {
    closePassword()
    ui.toast('Password changed. Use the new one on your other devices.')
  }
}

// ------------------------------------------------------------ backup
const fileInput = ref<HTMLInputElement | null>(null)

async function doExport() {
  const file = await exportAll()
  const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = backupFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  ui.toast(`Exported ${file.items.length} items`)
}

async function doImport(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const result = await importBackup(await file.text())
    ui.toast(
      result.items || result.lists
        ? `Imported ${result.items} items and ${result.lists} lists`
        : 'Nothing new to import',
    )
  } catch (err) {
    ui.toast(err instanceof Error ? err.message : 'Import failed')
  }
}

// ------------------------------------------------------------ reminders
const notify = ref<NotifyPermission>('default')
onMounted(async () => (notify.value = await notifyPermission()))

async function allowNotifications() {
  notify.value = await requestNotifyPermission()
  if (notify.value === 'granted') testNotification()
  else if (notify.value === 'denied') ui.toast('Notifications are blocked in the browser settings')
}

// Push: reminders even when the app is closed.
const push = ref<PushState>('unsupported')
const pushBusy = ref(false)
onMounted(async () => (push.value = await pushState()))

async function togglePush() {
  pushBusy.value = true
  try {
    if (push.value === 'on') {
      await disablePush()
      push.value = await pushState()
      ui.toast('Reminders now only pop up while the app is open')
    } else {
      push.value = await enablePush()
      notify.value = await notifyPermission()
      ui.toast('Done: reminders will arrive even when My Notes is closed')
    }
  } catch (e) {
    console.error(e)
    ui.toast(e instanceof Error && e.message ? e.message : 'Could not turn on notifications')
    notify.value = await notifyPermission()
  } finally {
    pushBusy.value = false
  }
}

async function testNotification() {
  const ok = await showNotification({ title: 'My Notes', body: 'Reminders will look like this.' })
  if (!ok) ui.toast('Could not show a notification')
}

// ------------------------------------------------------------ desktop (Tauri)
const autostart = ref(false)
const autostartReady = ref(false)

onMounted(async () => {
  if (!isTauri) return
  try {
    const { isEnabled } = await import('@tauri-apps/plugin-autostart')
    autostart.value = await isEnabled()
    autostartReady.value = true
  } catch (e) {
    console.warn('autostart unavailable', e)
  }
})

async function toggleAutostart() {
  const { enable, disable } = await import('@tauri-apps/plugin-autostart')
  try {
    if (autostart.value) await disable()
    else await enable()
    autostart.value = !autostart.value
  } catch (e) {
    ui.toast('Could not change the start-up setting')
    console.error(e)
  }
}
</script>

<template>
  <div class="h-full overflow-y-auto">
    <div
      class="mx-auto max-w-2xl px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16 md:px-8 md:pt-7"
    >
      <header class="mb-6 flex items-center gap-2">
        <button
          type="button"
          class="icon-btn -ml-2 md:hidden"
          aria-label="Show lists"
          @click="ui.sidebarOpen = true"
        >
          <Menu :size="20" />
        </button>
        <button
          v-if="settings.sidebarHidden"
          type="button"
          class="icon-btn -ml-2 hidden md:inline-flex"
          aria-label="Show sidebar"
          :title="`Show sidebar (${modKey}+\\)`"
          @click="settings.sidebarHidden = false"
        >
          <PanelLeftOpen :size="20" />
        </button>
        <button
          type="button"
          class="icon-btn -ml-2 hidden md:inline-flex"
          aria-label="Back"
          @click="router.back()"
        >
          <ChevronLeft :size="20" />
        </button>
        <h1 class="text-[28px] font-bold tracking-tight md:text-[32px]">Settings</h1>
      </header>

      <!-- Appearance -->
      <section class="card">
        <h2 class="card-title">Appearance</h2>
        <div class="flex rounded-xl bg-fill p-1" role="radiogroup" aria-label="Theme">
          <button
            v-for="t in themes"
            :key="t.id"
            type="button"
            role="radio"
            :aria-checked="settings.theme === t.id"
            class="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[14px] font-medium transition-all"
            :class="
              settings.theme === t.id
                ? 'bg-surface text-ink shadow-sm dark:bg-raised'
                : 'text-muted hover:text-ink'
            "
            @click="settings.theme = t.id"
          >
            <component :is="t.icon" :size="15" /> {{ t.label }}
          </button>
        </div>
      </section>

      <!-- New items -->
      <section class="card">
        <h2 class="card-title">New items</h2>
        <label class="row cursor-pointer">
          <span>
            <span class="block font-medium">Open new notes right away</span>
            <span class="block text-[13px] text-muted">
              Enter saves a note and opens it to write more (tasks are just saved). Shift+Enter
              saves and lets you type the next one.
            </span>
          </span>
          <input
            v-model="settings.openAfterCapture"
            type="checkbox"
            class="size-5 shrink-0 accent-(--accent)"
          />
        </label>
      </section>

      <!-- Reminders -->
      <section class="card">
        <h2 class="card-title">Reminders</h2>
        <label class="row mb-3 cursor-pointer border-b border-line pb-3">
          <span>
            <span class="block font-medium">Read times without @</span>
            <span class="block text-[13px] text-muted">
              “Call mom tomorrow 9am” sets a reminder. The chip shows it; × keeps the words as text.
            </span>
          </span>
          <input
            v-model="settings.plainTimes"
            type="checkbox"
            class="size-5 shrink-0 accent-(--accent)"
          />
        </label>
        <label class="row mb-3 cursor-pointer border-b border-line pb-3">
          <span>
            <span class="block font-medium">Reminders on checklist lines</span>
            <span class="block text-[13px] text-muted">
              In a note, “Book flights @fri 9am” at the end of a checklist line becomes a reminder
              for that line, once you leave it. Ticking the line clears it.
            </span>
          </span>
          <input
            v-model="settings.stepReminders"
            type="checkbox"
            class="size-5 shrink-0 accent-(--accent)"
            data-step-reminders-setting
          />
        </label>
        <div class="row">
          <span>
            <span class="block font-medium">Notifications on this device</span>
            <span class="block text-[13px] text-muted">
              <template v-if="notify === 'granted'"
                >On. Reminders pop up while My Notes is open{{
                  isTauri ? ' or in the tray' : ''
                }}.</template
              >
              <template v-else-if="notify === 'denied'"
                >Blocked. Allow notifications for this site in the browser settings.</template
              >
              <template v-else-if="notify === 'unsupported'"
                >Not available here. Reminders show inside the app and in red when
                overdue.</template
              >
              <template v-else>Off. Reminders show inside the app only.</template>
            </span>
          </span>
          <button
            v-if="notify === 'default'"
            type="button"
            class="btn-primary shrink-0"
            @click="allowNotifications"
          >
            <Bell :size="15" /> Allow
          </button>
          <button
            v-else-if="notify === 'granted'"
            type="button"
            class="btn-plain shrink-0"
            @click="testNotification"
          >
            <BellRing :size="15" /> Test
          </button>
        </div>
        <div v-if="push !== 'unsupported'" class="row mt-3 border-t border-line pt-3">
          <span>
            <span class="block font-medium">When My Notes is closed</span>
            <span class="block text-[13px] text-muted">
              <template v-if="push === 'on'"
                >On. Reminders arrive on this device even when the app is closed.</template
              >
              <template v-else-if="push === 'install'"
                >On iPhone and iPad, first add My Notes to the Home Screen (Share → Add to Home
                Screen), then open it from there and turn this on.</template
              >
              <template v-else-if="!auth.session"
                >Sign in to get reminders when the app is closed.</template
              >
              <template v-else>Off. Reminders only pop up while the app is open.</template>
            </span>
          </span>
          <button
            v-if="push === 'on' || (push === 'off' && auth.session)"
            type="button"
            class="shrink-0"
            :class="push === 'on' ? 'btn-plain' : 'btn-primary'"
            :disabled="pushBusy"
            @click="togglePush"
          >
            {{ push === 'on' ? 'Turn off' : 'Turn on' }}
          </button>
        </div>
        <p v-else-if="!isTauri" class="mt-3 border-t border-line pt-3 text-[13px] text-muted">
          Here a reminder can only pop up while the app is open. Missed ones show in red in
          Scheduled.
        </p>
      </section>

      <!-- Sync -->
      <section class="card">
        <h2 class="card-title">Sync</h2>
        <template v-if="supabaseConfigured">
          <div class="row">
            <span class="flex items-center gap-2.5">
              <Cloud v-if="sync.online" :size="18" class="text-accent" />
              <CloudOff v-else :size="18" class="text-muted" />
              <span>
                <span class="block font-medium">{{ sync.label }}</span>
                <span class="block text-[13px] text-muted">
                  Last synced: {{ lastSynced }}
                  <template v-if="sync.realtime"> · live updates on</template>
                </span>
              </span>
            </span>
            <button
              type="button"
              class="btn-plain h-8 px-3 text-[14px]"
              :disabled="sync.syncing || !auth.session"
              @click="syncNow"
            >
              <RefreshCw :size="14" :class="{ 'animate-spin': sync.syncing }" /> Sync now
            </button>
          </div>
          <p
            v-if="sync.error"
            class="mt-2 rounded-xl bg-danger/10 px-3 py-2 text-[13px] text-danger"
            role="alert"
          >
            {{ sync.error }}
          </p>
          <div class="row mt-3 border-t border-line pt-3">
            <span>
              <span class="block text-[13px] text-muted">Signed in as</span>
              <span class="block font-medium">{{ auth.email || '—' }}</span>
            </span>
            <RouterLink v-if="!auth.session" to="/login" class="btn-primary h-8 px-3 text-[14px]">
              <LogIn :size="14" /> Sign in
            </RouterLink>
            <button v-else type="button" class="btn-danger h-8 px-3 text-[14px]" @click="signOut">
              <LogOut :size="14" /> Sign out
            </button>
          </div>
          <div v-if="auth.session" class="mt-3 border-t border-line pt-3">
            <div v-if="!pwOpen" class="row">
              <span>
                <span class="block text-[13px] text-muted">Password</span>
                <span class="block font-medium tracking-widest">••••••••</span>
              </span>
              <button type="button" class="btn-plain h-8 px-3 text-[14px]" @click="pwOpen = true">
                <KeyRound :size="14" /> Change password
              </button>
            </div>
            <form v-else class="max-w-sm" @submit.prevent="savePassword">
              <h3 class="mb-3 font-medium">Change password</h3>
              <p
                v-if="pwInfo"
                class="mb-3 rounded-xl bg-accent-soft px-3 py-2 text-[13px] text-accent"
                role="status"
              >
                {{ pwInfo }}
              </p>
              <label class="mb-1.5 block text-[13px] font-medium text-muted" for="current-password"
                >Current password</label
              >
              <input
                id="current-password"
                v-model="pwCurrent"
                type="password"
                autocomplete="current-password"
                required
                class="field mb-4"
                autofocus
              />
              <NewPasswordFields
                v-model:password="pwNew"
                v-model:repeat="pwRepeat"
                id-prefix="change"
              />
              <p
                v-if="pwError"
                class="mt-3 rounded-xl bg-danger/10 px-3 py-2 text-[13px] text-danger"
                role="alert"
              >
                {{ pwError }}
              </p>
              <div class="mt-4 flex gap-2">
                <button type="submit" class="btn-primary h-9 px-4 text-[14px]" :disabled="pwBusy">
                  {{ pwBusy ? 'Saving…' : 'Save new password' }}
                </button>
                <button type="button" class="btn-plain h-9 px-4 text-[14px]" @click="closePassword">
                  Cancel
                </button>
              </div>
              <p class="mt-3 text-[13px] text-muted">
                Forgot your current password?
                <button
                  type="button"
                  class="font-medium text-accent hover:underline"
                  :disabled="pwBusy"
                  @click="sendResetLink"
                >
                  Email me a reset link
                </button>
              </p>
            </form>
          </div>
        </template>
        <template v-else>
          <div class="flex items-start gap-3">
            <CloudOff :size="20" class="mt-0.5 shrink-0 text-muted" />
            <p class="text-[14px] text-muted">
              <span class="block font-medium text-ink">Local-only mode</span>
              Everything is saved on this device only. To sync between devices, add your Supabase
              URL and public key (see the README), then rebuild the app.
            </p>
          </div>
        </template>
      </section>

      <!-- Data -->
      <section class="card">
        <h2 class="card-title">Your data</h2>
        <p class="mb-3 text-[14px] text-muted">
          {{ totals.items }} item{{ totals.items === 1 ? '' : 's' }} in {{ totals.lists }} list{{
            totals.lists === 1 ? '' : 's'
          }}. Export a backup file now and then, or before switching devices.
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" class="btn-plain" @click="doExport">
            <Download :size="15" /> Export to JSON
          </button>
          <button type="button" class="btn-plain" @click="fileInput?.click()">
            <Upload :size="15" /> Import from JSON
          </button>
          <input
            ref="fileInput"
            type="file"
            accept="application/json,.json"
            class="hidden"
            aria-label="Import backup file"
            data-import-input
            @change="doImport"
          />
        </div>
        <p class="mt-3 text-[12px] text-faint">
          Import merges with what you have: newer versions win and nothing is duplicated.
        </p>
      </section>

      <!-- Desktop -->
      <section v-if="isTauri" class="card">
        <h2 class="card-title">Desktop</h2>
        <label class="row cursor-pointer">
          <span>
            <span class="block font-medium">Start with Windows</span>
            <span class="block text-[13px] text-muted"
              >Opens quietly in the tray when you log in.</span
            >
          </span>
          <input
            type="checkbox"
            role="switch"
            class="switch"
            :checked="autostart"
            :disabled="!autostartReady"
            @change="toggleAutostart"
          />
        </label>
        <p class="mt-3 border-t border-line pt-3 text-[14px] text-muted">
          Press <kbd class="kbd">Ctrl</kbd> <kbd class="kbd">Shift</kbd>
          <kbd class="kbd">Space</kbd>
          anywhere in Windows for quick capture. Closing the window keeps My Notes in the tray.
        </p>
        <div class="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3" data-updates>
          <span class="flex-1 text-[14px]">
            <span class="block font-medium">Updates</span>
            <span class="block text-[13px] text-muted" role="status">
              <template v-if="!canUpdate"
                >Version {{ appVersion }} (updates only in the installed app).</template
              >
              <template v-else-if="updateState.kind === 'checking'">Checking…</template>
              <template v-else-if="updateState.kind === 'downloading'"
                >Downloading {{ updateState.version
                }}{{ updateState.percent !== null ? ` (${updateState.percent}%)` : '' }}…</template
              >
              <template v-else-if="updateState.kind === 'ready'"
                >Version {{ updateState.version }} is ready. Restart to use it.</template
              >
              <template v-else-if="updateState.kind === 'error'">{{
                updateState.message
              }}</template>
              <template v-else-if="updateState.kind === 'none'"
                >You have the latest version ({{ appVersion }}).</template
              >
              <template v-else
                >Version {{ appVersion }}. Checked on start and every 6 hours.</template
              >
            </span>
          </span>
          <button
            v-if="updateState.kind === 'ready'"
            type="button"
            class="btn-primary h-9 px-4 text-[14px]"
            @click="installAndRestart()"
          >
            Restart now
          </button>
          <button
            v-else-if="canUpdate"
            type="button"
            class="btn-plain"
            :disabled="updateState.kind === 'checking' || updateState.kind === 'downloading'"
            @click="checkForUpdate()"
          >
            Check for updates
          </button>
        </div>
      </section>

      <!-- Help -->
      <section class="card">
        <h2 class="card-title">Help</h2>
        <button type="button" class="btn-plain" @click="ui.cheatSheetOpen = true">
          <Keyboard :size="15" /> Keyboard shortcuts
        </button>
        <p class="mt-4 text-[12px] text-faint">
          My Notes · version {{ appVersion }} · items in the Trash are deleted after 30 days.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
@reference '../assets/main.css';

.card {
  @apply mb-4 rounded-2xl border border-line bg-surface p-4 md:p-5;
}
.card-title {
  @apply mb-3 text-[13px] font-semibold tracking-wide text-muted uppercase;
}
.row {
  @apply flex items-center justify-between gap-3;
}
.switch {
  @apply relative h-[31px] w-[51px] shrink-0 cursor-pointer appearance-none rounded-full bg-fill transition-colors duration-200 checked:bg-(--c-green) disabled:opacity-40;
}
.switch::after {
  content: '';
  @apply absolute top-[2px] left-[2px] size-[27px] rounded-full bg-white shadow transition-transform duration-200;
}
.switch:checked::after {
  transform: translateX(20px);
}
</style>
