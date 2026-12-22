// Sets up push notifications for reminders on the Supabase project. Safe to run again.
//
//   node scripts/setup-push.mjs
//
// Needs .env.local (VITE_SUPABASE_URL) and .supabase-token (a Supabase personal access token,
// from supabase.com/dashboard/account/tokens). It:
//   1. makes the VAPID keys and the cron secret once, kept in .env.local (never committed);
//   2. gives them to the Edge Function as secrets;
//   3. runs supabase/schema.sql (tables, functions);
//   4. deploys supabase/functions/send-reminders and snooze-reminder (no sign-in check: they
//      check the cron secret, or a snooze token, themselves);
//   5. schedules the job that calls the function every 30 seconds when a reminder is due.
// The public VAPID key must also be set on Vercel as VITE_VAPID_PUBLIC_KEY (printed at the end).
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const SITE = 'https://dbnotes-app.vercel.app'
const envPath = join(root, '.env.local')
const tokenPath = join(root, '.supabase-token')
if (!existsSync(envPath) || !existsSync(tokenPath)) {
  console.error('Needs .env.local and .supabase-token in the project folder.')
  process.exit(1)
}
const token = readFileSync(tokenPath, 'utf8').trim()
const readEnv = () =>
  Object.fromEntries(
    readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim()]),
  )
let env = readEnv()
const ref = env.VITE_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1]
if (!ref) {
  console.error('VITE_SUPABASE_URL in .env.local is not a supabase.co address.')
  process.exit(1)
}
const api = `https://api.supabase.com/v1/projects/${ref}`
const auth = { Authorization: `Bearer ${token}` }

async function call(path, init = {}) {
  const r = await fetch(api + path, { ...init, headers: { ...auth, ...init.headers } })
  const text = await r.text()
  if (!r.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${r.status} ${text.slice(0, 500)}`)
  return text ? JSON.parse(text) : null
}
const sql = (query) =>
  call('/database/query', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
const quote = (s) => `'${String(s).replace(/'/g, "''")}'`

// ---------------------------------------------------------------- 1. keys, made once
const b64url = (buf) => Buffer.from(buf).toString('base64url')
if (!env.VITE_VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const jwk = privateKey.export({ format: 'jwk' })
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-65) // 0x04 | x | y
  appendFileSync(
    envPath,
    `\n# Push notifications (scripts/setup-push.mjs). The private key must stay secret.\n` +
      `VITE_VAPID_PUBLIC_KEY=${b64url(raw)}\nVAPID_PRIVATE_KEY=${jwk.d}\n`,
  )
  console.log('Made new VAPID keys (in .env.local).')
}
if (!env.MY_NOTES_CRON_SECRET) {
  appendFileSync(envPath, `MY_NOTES_CRON_SECRET=${randomBytes(32).toString('hex')}\n`)
}
env = readEnv()

// ---------------------------------------------------------------- 2. function secrets
await call('/secrets', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify([
    { name: 'MY_NOTES_VAPID_SUBJECT', value: SITE },
    { name: 'MY_NOTES_VAPID_PUBLIC_KEY', value: env.VITE_VAPID_PUBLIC_KEY },
    { name: 'MY_NOTES_VAPID_PRIVATE_KEY', value: env.VAPID_PRIVATE_KEY },
    { name: 'MY_NOTES_CRON_SECRET', value: env.MY_NOTES_CRON_SECRET },
  ]),
})
console.log('Function secrets set.')

// ---------------------------------------------------------------- 3. deploy the functions
// Each gets its index.ts plus shared files next to it (the app's repeat rules, the snooze token).
const fnDir = (...p) => join(root, 'supabase', 'functions', ...p)
const shared = {
  'repeat.ts': join(root, 'src', 'lib', 'repeat.ts'),
  'token.ts': fnDir('_shared', 'token.ts'),
}
async function deployFunction(name) {
  const form = new FormData()
  form.append('metadata', JSON.stringify({ name, entrypoint_path: 'index.ts', verify_jwt: false }))
  for (const [file, path] of [['index.ts', fnDir(name, 'index.ts')], ...Object.entries(shared)]) {
    form.append('file', new Blob([readFileSync(path)], { type: 'application/typescript' }), file)
  }
  await call(`/functions/deploy?slug=${name}`, { method: 'POST', body: form })
  console.log(`Function ${name} deployed.`)
}
const slug = 'send-reminders'

// ---------------------------------------------------------------- 4. tables and functions (before the functions that use them)
await sql(readFileSync(join(root, 'supabase', 'schema.sql'), 'utf8'))
console.log('schema.sql applied.')

await deployFunction(slug)
await deployFunction('snooze-reminder')

// ---------------------------------------------------------------- 5. the scheduled job
await sql(`
  create extension if not exists pg_net;
  create extension if not exists pg_cron;
  do $$
  declare existing uuid;
  begin
    select id into existing from vault.secrets where name = 'my_notes_cron_secret';
    if existing is null then
      perform vault.create_secret(${quote(env.MY_NOTES_CRON_SECRET)}, 'my_notes_cron_secret');
    else
      perform vault.update_secret(existing, ${quote(env.MY_NOTES_CRON_SECRET)});
    end if;
  end $$;
  select cron.schedule('my-notes-reminders', '30 seconds', $job$
    select net.http_post(
      url := ${quote(`https://${ref}.supabase.co/functions/v1/${slug}`)},
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret',
        (select decrypted_secret from vault.decrypted_secrets where name = 'my_notes_cron_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 20000
    )
    where public.my_notes_has_due_reminders();
  $job$);
  select cron.schedule('my-notes-reminders-cleanup', '17 3 * * *', $job$
    delete from public.reminder_pushes where sent_at < now() - interval '30 days';
  $job$);
`)
console.log('Scheduled job set (every 30 seconds, only calls the function when something is due).')

console.log(`\nDone. Public key for Vercel (VITE_VAPID_PUBLIC_KEY):\n${env.VITE_VAPID_PUBLIC_KEY}`)
