// Supabase Edge Function: pushes due reminders to every device that allowed notifications.
// Called by the scheduled job (pg_cron + pg_net, see scripts/setup-push.mjs) only when
// something is due. Deployed without JWT check; the x-cron-secret header guards it instead.
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'
// Copied next to this file when deployed (scripts/setup-push.mjs): the app's own repeat rules,
// and the token the snooze buttons need.
import { cleanRepeat, nextAfterDue } from './repeat.ts'
import { snoozeToken } from './token.ts'

const env = (name: string) => {
  const v = Deno.env.get(name)
  if (!v) throw new Error(`Missing secret ${name}`)
  return v
}

webpush.setVapidDetails(
  env('MY_NOTES_VAPID_SUBJECT'),
  env('MY_NOTES_VAPID_PUBLIC_KEY'),
  env('MY_NOTES_VAPID_PRIVATE_KEY'),
)
const cronSecret = env('MY_NOTES_CRON_SECRET')
const snoozeUrl = `${env('SUPABASE_URL')}/functions/v1/snooze-reminder`
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
})

type Due = {
  user_id: string
  item_id: string
  /** The item id, or "item#line" for a reminder on a checklist line. */
  push_key: string
  list_id: string
  title: string
  body_text: string | null
  remind_at: number
  kind: string
  repeat: unknown
  /** The checklist line's text; null for the item's own reminder. */
  step_text: string | null
}
type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string }

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })

/** Constant-time compare, so the secret can't be guessed from response times. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (!same(req.headers.get('x-cron-secret') ?? '', cronSecret))
    return json({ error: 'Forbidden' }, 403)

  const { data: due, error } = await db.rpc('my_notes_claim_due_reminders')
  if (error) return json({ error: error.message }, 500)
  const reminders = (due ?? []) as Due[]
  if (!reminders.length) return json({ reminders: 0, sent: 0 })

  const users = [...new Set(reminders.map((r) => r.user_id))]
  const { data: subs, error: subError } = await db
    .from('push_subscriptions')
    .select('user_id, endpoint, p256dh, auth')
    .in('user_id', users)
  if (subError) return json({ error: subError.message }, 500)

  let sent = 0
  const gone: string[] = []
  const used: string[] = []
  const failures: string[] = []
  await Promise.all(
    reminders.map(async (r) => {
      const body = (r.body_text ?? '').split('\n').find((l) => l.trim()) ?? ''
      const remindAt = Number(r.remind_at)
      const url = `/list/${encodeURIComponent(r.list_id)}/${encodeURIComponent(r.item_id)}`
      // A checklist line: its text, then the note it is in. No snooze buttons (they move the
      // item's own reminder).
      const payload =
        r.step_text !== null
          ? JSON.stringify({
              title: r.step_text || 'Checklist line',
              body: `Reminder · ${r.title || 'Untitled'}`,
              tag: `reminder-${r.push_key}`,
              url,
            })
          : JSON.stringify({
              title: r.title || 'Untitled',
              body: body ? `Reminder · ${body}` : 'Reminder',
              tag: `reminder-${r.item_id}`,
              url,
              itemId: r.item_id,
              // For the snooze buttons (public/push-sw.js -> snooze-reminder).
              snooze: {
                url: snoozeUrl,
                u: r.user_id,
                i: r.item_id,
                r: remindAt,
                t: await snoozeToken(cronSecret, r.user_id, r.item_id, remindAt),
              },
            })
      await Promise.all(
        ((subs ?? []) as Sub[])
          .filter((s) => s.user_id === r.user_id)
          .map(async (s) => {
            try {
              await webpush.sendNotification(
                { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
                payload,
                { TTL: 3600, urgency: 'high' },
              )
              sent++
              used.push(s.endpoint)
            } catch (e) {
              const status = (e as { statusCode?: number }).statusCode
              // 404 / 410: the device unsubscribed or the app was removed.
              if (status === 404 || status === 410) gone.push(s.endpoint)
              else failures.push(`${status ?? ''} ${(e as Error).message}`.trim())
            }
          }),
      )
    }),
  )

  // A repeating note moves on to its next date once it has rung (a repeating task waits until
  // it is ticked off). The devices do the same when they are open; both get the same date.
  const now = Date.now()
  for (const r of reminders) {
    const rule = cleanRepeat(r.repeat)
    if (!rule || r.kind !== 'note' || r.step_text !== null) continue
    const from = Number(r.remind_at)
    await db.rpc('my_notes_move_reminder', {
      p_user: r.user_id,
      p_item: r.item_id,
      p_from: from,
      p_to: nextAfterDue(rule, from, now),
    })
  }

  if (gone.length) await db.from('push_subscriptions').delete().in('endpoint', gone)
  if (used.length)
    await db
      .from('push_subscriptions')
      .update({ last_sent_at: new Date().toISOString() })
      .in('endpoint', [...new Set(used)])
  return json({ reminders: reminders.length, sent, removed: gone.length, failures })
})
