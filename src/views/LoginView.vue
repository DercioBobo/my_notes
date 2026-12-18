<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const email = ref('')
const password = ref('')
const error = ref<string | null>(null)
const busy = ref(false)

async function submit() {
  if (busy.value) return
  error.value = null
  busy.value = true
  const err = await auth.signIn(email.value, password.value)
  busy.value = false
  if (err) {
    error.value = err
    return
  }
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
      <h1 class="text-center text-[24px] font-bold tracking-tight">My Notes</h1>
      <p class="mt-1 mb-6 text-center text-[14px] text-muted">Sign in to sync your devices.</p>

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
      <label class="mb-1.5 block text-[13px] font-medium text-muted" for="password">Password</label>
      <input
        id="password"
        v-model="password"
        type="password"
        autocomplete="current-password"
        required
        class="field"
      />

      <p v-if="error" class="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-[14px] text-danger" role="alert">
        {{ error }}
      </p>

      <button type="submit" class="btn-primary mt-6 h-11 w-full" :disabled="busy">
        {{ busy ? 'Signing in…' : 'Sign in' }}
      </button>
      <p class="mt-4 text-center text-[12px] text-faint">
        This is a private app. There is no sign-up.
      </p>
    </form>
  </main>
</template>
