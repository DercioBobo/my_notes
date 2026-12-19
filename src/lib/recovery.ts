/**
 * The password reset email links to Supabase, which sends the browser back to the app with the
 * result in the URL hash:
 *   #access_token=…&refresh_token=…&type=recovery          (link worked)
 *   #error=access_denied&error_code=otp_expired&…           (link expired or already used)
 * It is read once at start-up, before the router touches the URL, and then removed from the
 * address bar so the tokens don't stay in the history.
 */

export type Recovery =
  | { ok: true; accessToken: string; refreshToken: string }
  | { ok: false; error: string }

function read(): Recovery | null {
  if (typeof window === 'undefined') return null
  const raw = window.location.hash.replace(/^#\/?/, '')
  if (!raw.includes('=')) return null
  const p = new URLSearchParams(raw)
  let result: Recovery | null = null
  if (p.get('type') === 'recovery' && p.get('access_token') && p.get('refresh_token')) {
    result = { ok: true, accessToken: p.get('access_token')!, refreshToken: p.get('refresh_token')! }
  } else if (p.get('error') || p.get('error_code')) {
    const expired = /expired|invalid/i.test(`${p.get('error_code')} ${p.get('error_description')}`)
    result = {
      ok: false,
      error: expired
        ? 'This reset link has expired or was already used. Ask for a new one.'
        : (p.get('error_description') ?? 'The reset link did not work. Ask for a new one.'),
    }
  }
  if (result) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
  return result
}

/** Captured once when the app loads. */
export const recovery: Recovery | null = read()

/** Where the reset link should send the browser: this site's reset page (web only). */
export function resetRedirectUrl(): string | undefined {
  const { protocol, origin } = window.location
  return protocol === 'https:' || protocol === 'http:' ? `${origin}/reset-password` : undefined
}
