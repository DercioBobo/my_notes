import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkNewPassword, friendlyError } from '@/stores/auth'

/** lib/recovery reads the URL once when it is loaded, so load it fresh for each case. */
async function recoveryFor(url: string) {
  window.history.replaceState(null, '', url)
  vi.resetModules()
  return (await import('@/lib/recovery')).recovery
}

afterEach(() => window.history.replaceState(null, '', '/'))

describe('password reset link', () => {
  it('reads the tokens and removes them from the address bar', async () => {
    const r = await recoveryFor(
      '/reset-password#access_token=AAA&expires_in=3600&refresh_token=RRR&token_type=bearer&type=recovery',
    )
    expect(r).toEqual({ ok: true, accessToken: 'AAA', refreshToken: 'RRR' })
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/reset-password')
  })

  it('explains an expired or used link', async () => {
    const r = await recoveryFor(
      '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    )
    expect(r).toEqual({
      ok: false,
      error: 'This reset link has expired or was already used. Ask for a new one.',
    })
    expect(window.location.hash).toBe('')
  })

  it('ignores ordinary URLs and desktop hash routes', async () => {
    expect(await recoveryFor('/list/inbox')).toBeNull()
    expect(await recoveryFor('/#/list/inbox')).toBeNull()
    expect(await recoveryFor('/#/login?forgot=1')).toBeNull()
    expect(window.location.hash).toBe('#/login?forgot=1')
  })

  it('ignores a sign-in link that is not a password reset', async () => {
    expect(await recoveryFor('/#access_token=A&refresh_token=R&type=magiclink')).toBeNull()
  })
})

describe('new password rules', () => {
  it('needs 8 characters and the same password twice', () => {
    expect(checkNewPassword('short', 'short')).toBe('Use at least 8 characters.')
    expect(checkNewPassword('long enough', 'long enougH')).toBe('The two passwords are not the same.')
    expect(checkNewPassword('long enough', 'long enough')).toBeNull()
  })

  it('turns Supabase errors into plain words', () => {
    expect(friendlyError('Failed to fetch')).toBe('No connection. Check your internet.')
    expect(friendlyError('email rate limit exceeded')).toMatch(/Too many emails/)
    expect(friendlyError('For security purposes, you can only request this after 42 seconds.')).toMatch(
      /Too many emails/,
    )
    expect(friendlyError('New password should be different from the old password.')).toBe(
      'The new password must be different from the old one.',
    )
    expect(friendlyError('Token has expired or is invalid')).toMatch(/expired or was already used/)
    expect(friendlyError('Password should be at least 8 characters.')).toMatch(/too weak/)
    expect(friendlyError('Something else')).toBe('Something else')
  })
})
