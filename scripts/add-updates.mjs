// Vercel build step (see vercel.json buildCommand): copies the desktop app's latest update
// (releases/updates/, made by `npm run release`) into the site as /updates/. Runs after
// `vite build`, so the files never end up inside the desktop app itself.
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const from = join(root, 'releases', 'updates')
if (existsSync(join(from, 'latest.json'))) {
  cpSync(from, join(root, 'dist', 'updates'), { recursive: true })
  console.log('Added desktop update files to dist/updates')
} else {
  console.warn('No releases/updates/latest.json: the site has no desktop update.')
}
