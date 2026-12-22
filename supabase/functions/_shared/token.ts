// Shared by send-reminders (makes the token) and snooze-reminder (checks it).
// Copied next to each function's index.ts when deployed (scripts/setup-push.mjs).

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/** Allows snoozing one reminder: this user, this item, this reminder time. */
export async function snoozeToken(secret: string, user: string, item: string, remindAt: number) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`snooze:${user}:${item}:${remindAt}`),
  )
  return b64url(sig)
}

/** Constant-time compare, so a token can't be guessed from response times. */
export function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
