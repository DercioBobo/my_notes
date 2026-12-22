import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '@/sync/supabase'
import { resetRedirectUrl } from '@/lib/recovery'
import { disablePush } from '@/lib/push'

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

  // ---------------------------------------------------------------- passwords

  /** A remembered account on this device that is not `emailAddress`: resetting would mix data. */
  function otherAccount(emailAddress: string): string | null {
    const mine = account.value?.email
    return mine && mine.toLowerCase() !== emailAddress.trim().toLowerCase() ? mine : null
  }

  /**
   * Emails a reset link. Says nothing about whether the email has an account.
   * The link opens the web app's reset page (the desktop app and installed iPhone app can't
   * receive links, so the page opens in the browser).
   */
  async function requestPasswordReset(emailAddress: string): Promise<string | null> {
    if (!supabase) return 'Sync is not configured.'
    const other = otherAccount(emailAddress)
    if (other) return `This device is signed in as ${other}. Sign out first to use another account.`
    const { error } = await supabase.auth.resetPasswordForEmail(emailAddress.trim(), {
      redirectTo: resetRedirectUrl(),
    })
    return error ? friendlyError(error.message) : null
  }

  /**
   * Sets a new password with the tokens from the reset link. Using them signs this device in,
   * so the new password can be saved straight away.
   */
  async function resetPassword(
    tokens: { accessToken: string; refreshToken: string },
    newPassword: string,
  ): Promise<string | null> {
    if (!supabase) return 'Sync is not configured.'
    // Check whose link it is before switching sessions, so another account's data never mixes in.
    const other = otherAccount(emailInToken(tokens.accessToken) ?? '')
    if (other) return `This link is for another account. This device is signed in as ${other}.`
    const { data, error } = await supabase.auth.setSession({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
    })
    if (error || !data.session) {
      return friendlyError(error?.message ?? 'Token has expired or is invalid')
    }
    remember(data.session)
    const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
    return updateError ? friendlyError(updateError.message) : null
  }

  /** Changes the password of the signed-in account after checking the current one. */
  async function changePassword(current: string, next: string): Promise<string | null> {
    if (!supabase) return 'Sync is not configured.'
    if (!session.value) return 'Sign in first (or check your connection).'
    const check = await supabase.auth.signInWithPassword({ email: email.value, password: current })
    if (check.error) {
      return /invalid login credentials/i.test(check.error.message)
        ? 'Your current password is wrong.'
        : friendlyError(check.error.message)
    }
    remember(check.data.session)
    const { error } = await supabase.auth.updateUser({ password: next })
    return error ? friendlyError(error.message) : null
  }

  async function signOut(): Promise<void> {
    // This device must not get the next person's reminders (nor theirs, signed out).
    await disablePush().catch(() => undefined)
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

  return {
    session,
    account,
    ready,
    canUseApp,
    userId,
    email,
    init,
    signIn,
    signOut,
    requestPasswordReset,
    resetPassword,
    changePassword,
  }
})

/** The email inside a Supabase access token (a JWT), read without any network call. */
function emailInToken(jwt: string): string | null {
  try {
    const part = jwt.split('.')[1] ?? ''
    const payload = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { email?: string }
    return payload.email ?? null
  } catch {
    return null
  }
}

/** Supabase error messages in plain words. */
export function friendlyError(message: string): string {
  if (/fetch|network|failed to fetch/i.test(message)) return 'No connection. Check your internet.'
  if (/rate limit|security purposes|too many/i.test(message)) {
    return 'Too many emails were sent. Wait a few minutes and try again.'
  }
  if (/expired|otp|token/i.test(message)) {
    return 'This reset link has expired or was already used. Ask for a new one.'
  }
  if (/should be different|same.?password/i.test(message)) {
    return 'The new password must be different from the old one.'
  }
  if (/password/i.test(message) && /least|short|weak|characters/i.test(message)) {
    return `The password is too weak: ${message}`
  }
  return message
}

export const PASSWORD_MIN = 8

/** Checks a new password and its repeat. Returns a message, or null when it is fine. */
export function checkNewPassword(password: string, repeat: string): string | null {
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`
  if (password !== repeat) return 'The two passwords are not the same.'
  return null
}
