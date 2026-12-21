// Deploys the web app to Vercel (production), with the desktop app's latest update.
//
//   npm run deploy
//
// Uploads this folder (see .vercelignore: secrets and build folders are left out, but
// releases/updates/ from `npm run release` is included), and Vercel builds it with
// `npm run build-only && node scripts/add-updates.mjs` (vercel.json).
import { existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
if (!existsSync(join(root, 'releases', 'updates', 'latest.json'))) {
  console.warn('No releases/updates/latest.json: the desktop app will find no update on the site.')
}
execSync('npx --yes vercel@latest deploy --prod --yes', { cwd: root, stdio: 'inherit' })
