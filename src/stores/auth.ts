import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '@/sync/supabase'

const ACCOUNT_KEY = 'my-notes:account'

interface Account {
  id: string
  email: string
}

function readAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY)
    return raw ? (JSON.parse(raw) as Account) : null
  } catch {
    return null
  }
}

/**
 * Sign-in state. After the first successful sign-in the account is remembered on the device,
 * so the app keeps working offline even when the access token has expired. Sync simply waits
 * until a valid session is available again.
 */
export const useAuthStore = defineStore('auth', () => {
  const session = shallowRef<Session | null>(null)
  const account = ref<Account | null>(readAccount())
  const ready = ref(!supabaseConfigured)

  /** True when the app may be used: local-only mode, or this device has signed in before. */
  const canUseApp = computed(() => !supabaseConfigured || account.value !== null)
  const userId = computed(() => session.value?.user.id ?? account.value?.id ?? null)
  const email = computed(() => session.value?.user.email ?? account.value?.email ?? '')

  function remember(s: Session | null) {
    session.value = s
    if (s?.user) {
      account.value = { id: s.user.id, email: s.user.email ?? '' }
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account.value))
    }
  }

  let initPromise: Promise<void> | null = null
  function init(): Promise<void> {
    if (!supabase) return Promise.resolve()
    initPromise ??= (async () => {
      try {
        const { data } = await supabase.auth.getSession()
        remember(data.session)
      } catch (e) {
        console.warn('Could not restore the session (offline?)', e)
      }
      supabase.auth.onAuthStateChange((_event, s) => {
        // Supabase may report "signed out" when a refresh fails; the account stays
        // remembered so local data remains usable. Only signOut() forgets it.
        if (s) remember(s)
        else session.value = null
      })
      ready.value = true
    })()
    return initPromise
  }

  async function signIn(emailAddress: string, password: string): Promise<string | null> {
    if (!supabase) return 'Sync is not configured.'
    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailAddress.trim(),
      password,
    })
    if (error) {
      if (/fetch|network/i.test(error.message)) return 'No connection. Check your internet.'
      if (/invalid login credentials/i.test(error.message)) return 'Wrong email or password.'
      return error.message
    }
    remember(data.session)
    return null
  }

  async function signOut(): Promise<void> {
    if (supabase) {
      try {
        await supabase.auth.signOut()
      } catch {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      }
    }
    session.value = null
    account.value = null
    localStorage.removeItem(ACCOUNT_KEY)
  }

  return { session, account, ready, canUseApp, userId, email, init, signIn, signOut }
})
