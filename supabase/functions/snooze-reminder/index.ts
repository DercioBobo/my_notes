// Supabase Edge Function: the "10 min" / "Tomorrow" / "1 hour" buttons on a reminder
// notification. The service worker calls it, even when the app is closed, so it has no sign-in:
// every pushed reminder carries a token (an HMAC made by send-reminders) that allows moving
// that one reminder, and only while it is still the same reminder.
// Deployed without JWT check (scripts/setup-push.mjs).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { same, snoozeToken } from './token.ts'

const env = (name: string) => {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing secret ${name}`)
  return v
}
const secret = env('MY_NOTES_CRON_SECRET')
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = 24 * 60 * 60 * 1000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  let body: { u?: unknown; i?: unknown; r?: unknown; t?: unknown; at?: unknown }
  try {
    body = JSON.parse(await req.text())
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  const { u, i, r, t, at } = body
  if (
    typeof u !== 'string' ||
    !UUID.test(u) ||
    typeof i !== 'string' ||
    i.length > 100 ||
    typeof r !== 'number' ||
    typeof t !== 'string' ||
    typeof at !== 'number'
  ) {
    return json({ error: 'Bad request' }, 400)
  }
  const now = Date.now()
  if (at < now - 60_000 || at > now + 8 * DAY) return json({ error: 'Bad time' }, 400)
  if (!same(t, await snoozeToken(secret, u, i, r))) return json({ error: 'Forbidden' }, 403)

  const { data, error } = await db.rpc('my_notes_move_reminder', {
    p_user: u,
    p_item: i,
    p_from: r,
    p_to: Math.round(at),
    p_snooze: true,
  })
  if (error) return json({ error: error.message }, 500)
  // false: the reminder was changed or ticked off since (nothing to do).
  return json({ moved: !!data })
})
