import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

export const AUTH_STORAGE_KEY = 'my-notes:auth'

/** Refuses secret keys: only the public anon / publishable key may ever be used in the app. */
export function isSecretKey(k: string): boolean {
  if (k.startsWith('sb_secret_')) return true
  const parts = k.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(atob(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'))) as {
      role?: string
    }
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

function makeClient(): SupabaseClient | null {
  if (!url || !key) return null
  if (isSecretKey(key)) {
    console.error(
      'My Notes: VITE_SUPABASE_ANON_KEY is a SECRET / service_role key. It was ignored. ' +
        'Use the public anon (publishable) key instead. Running in local-only mode.',
    )
    return null
  }
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: AUTH_STORAGE_KEY,
    },
  })
}

export const supabase = makeClient()

/** False = local-only mode (no keys set). */
export const supabaseConfigured = supabase !== null
