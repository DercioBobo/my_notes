<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft } from '@lucide/vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

/** signin → forgot (ask for a reset link) → sent (check your email). */
type Mode = 'signin' | 'forgot' | 'sent'
const mode = ref<Mode>(route.query.forgot ? 'forgot' : 'signin')
const email = ref(typeof route.query.email === 'string' ? route.query.email : (auth.account?.email ?? ''))
const password = ref('')
const error = ref<string | null>(null)
const info = ref<string | null>(null)
const busy = ref(false)

const subtitle = computed(
  () =>
    ({
      signin: 'Sign in to sync your devices.',
      forgot: 'We will email you a link to choose a new password.',
      sent: 'Check your email.',
    })[mode.value],
)

async function go(next: Mode) {
  mode.value = next
  error.value = null
  if (next !== 'sent') info.value = null
  await nextTick()
  document.querySelector<HTMLInputElement>('form input:not([readonly])')?.focus()
}

async function run(task: () => Promise<string | null>): Promise<boolean> {
  if (busy.value) return false
  error.value = null
  busy.value = true
  try {
    const err = await task()
    error.value = err
    return !err
  } finally {
    busy.value = false
  }
}

async function signIn() {
  if (await run(() => auth.signIn(email.value, password.value))) router.replace('/')
}

async function sendLink() {
  if (await run(() => auth.requestPasswordReset(email.value))) {
    info.value =
      `If ${email.value.trim()} has an account, a reset link is on its way. It can take a minute; check the spam folder too. The link works once, for 1 hour. After choosing a new password, sign in here with it.`
    go('sent')
  }
}

function submit() {
  if (mode.value === 'signin') signIn()
  else if (mode.value === 'forgot') sendLink()
  else go('signin')
}
</script>

<template>
  <main class="flex min-h-full items-center justify-center px-5 py-10">
    <form
      class="row-in w-full max-w-sm rounded-[28px] border border-line bg-surface p-7 shadow-xl shadow-black/5"
      @submit.prevent="submit"
    >
      <img src="/pwa-192x192.png" alt="" class="mx-auto mb-4 size-16 rounded-[18px] shadow-md" />
      <h1 class="text-center text-[24px] font-bold tracking-tight">
        {{ mode === 'signin' ? 'My Notes' : 'Reset password' }}
      </h1>
      <p class="mt-1 mb-6 text-center text-[14px] text-muted">{{ subtitle }}</p>

      <p
        v-if="info"
        class="mb-4 rounded-xl bg-accent-soft px-3 py-2 text-[14px] text-accent"
        role="status"
      >
        {{ info }}
      </p>

      <template v-if="mode !== 'sent'">
        <label class="mb-1.5 block text-[13px] font-medium text-muted" for="email">Email</label>
        <input
          id="email"
          v-model="email"
          type="email"
          autocomplete="username"
          required
          class="field mb-4"
          autofocus
        />
      </template>

      <template v-if="mode === 'signin'">
        <div class="mb-1.5 flex items-baseline justify-between">
          <label class="block text-[13px] font-medium text-muted" for="password">Password</label>
          <button
            type="button"
            class="text-[13px] font-medium text-accent hover:underline"
            @click="go('forgot')"
          >
            Forgot password?
          </button>
        </div>
        <input
          id="password"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
          class="field"
        />
      </template>

      <p
        v-if="error"
        class="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger"
        role="alert"
      >
        {{ error }}
      </p>

      <button type="submit" class="btn-primary mt-6 h-11 w-full" :disabled="busy">
        <template v-if="mode === 'signin'">{{ busy ? 'Signing in…' : 'Sign in' }}</template>
        <template v-else-if="mode === 'forgot'">{{ busy ? 'Sending…' : 'Email me a reset link' }}</template>
        <template v-else>Back to sign in</template>
      </button>

      <div v-if="mode === 'forgot'" class="mt-4 flex items-center justify-between text-[13px]">
        <button
          type="button"
          class="flex items-center gap-1 font-medium text-muted hover:text-ink"
          @click="go('signin')"
        >
          <ChevronLeft :size="15" /> Back to sign in
        </button>
      </div>
      <p v-else-if="mode === 'sent'" class="mt-4 text-center text-[13px]">
        <button type="button" class="font-medium text-accent hover:underline" @click="go('forgot')">
          Send it again
        </button>
      </p>
      <p v-else class="mt-4 text-center text-[12px] text-faint">
        This is a private app. There is no sign-up.
      </p>
    </form>
  </main>
</template>
