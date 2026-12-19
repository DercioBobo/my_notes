<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import NewPasswordFields from '@/components/NewPasswordFields.vue'
import { checkNewPassword, useAuthStore } from '@/stores/auth'
import { recovery } from '@/lib/recovery'
import { useUiStore } from '@/stores/ui'

/**
 * Opened from the link in the reset email (Supabase sends the browser here with the tokens in
 * the URL hash, read at start-up by lib/recovery). The tokens are only used on submit.
 */
const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()

const tokens = recovery?.ok ? recovery : null
const password = ref('')
const repeat = ref('')
const error = ref<string | null>(recovery && !recovery.ok ? recovery.error : null)
const busy = ref(false)
const done = ref(false)

async function submit() {
  if (busy.value || !tokens) return
  const problem = checkNewPassword(password.value, repeat.value)
  if (problem) {
    error.value = problem
    return
  }
  error.value = null
  busy.value = true
  const err = await auth.resetPassword(tokens, password.value)
  busy.value = false
  if (err) {
    error.value = err
    return
  }
  done.value = true
  ui.toast('Password changed. You are signed in.')
  router.replace('/')
}
</script>

<template>
  <main class="flex min-h-full items-center justify-center px-5 py-10">
    <form
      class="row-in w-full max-w-sm rounded-[28px] border border-line bg-surface p-7 shadow-xl shadow-black/5"
      @submit.prevent="submit"
    >
      <img src="/pwa-192x192.png" alt="" class="mx-auto mb-4 size-16 rounded-[18px] shadow-md" />
      <h1 class="text-center text-[24px] font-bold tracking-tight">Choose a new password</h1>

      <template v-if="tokens && !done">
        <p class="mt-1 mb-6 text-center text-[14px] text-muted">
          After saving, you are signed in on this device.
        </p>
        <NewPasswordFields v-model:password="password" v-model:repeat="repeat" id-prefix="link" />
        <p
          v-if="error"
          class="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger"
          role="alert"
        >
          {{ error }}
        </p>
        <button type="submit" class="btn-primary mt-6 h-11 w-full" :disabled="busy">
          {{ busy ? 'Saving…' : 'Set new password' }}
        </button>
      </template>
      <template v-else-if="!done">
        <p
          v-if="error"
          class="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger"
          role="alert"
        >
          {{ error }}
        </p>
        <p v-else class="mt-2 mb-2 text-center text-[14px] text-muted">
          Open this page from the link in the password reset email.
        </p>
      </template>

      <p class="mt-4 text-center text-[13px]">
        <RouterLink
          :to="{ path: '/login', query: { forgot: '1' } }"
          class="font-medium text-accent hover:underline"
          >{{ tokens ? 'Ask for a new link' : 'Ask for a new reset link' }}</RouterLink
        >
      </p>
    </form>
  </main>
</template>
