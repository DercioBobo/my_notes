// Releases a new version of the desktop app: the installed apps update themselves.
//
//   npm run release -- 1.2.0 "What changed, in one line"
//
// 1. Sets the version in package.json, src-tauri/tauri.conf.json and src-tauri/Cargo.toml.
// 2. Builds the signed Windows installer (needs the signing key, see below).
// 3. Puts the installer, its signature and latest.json in releases/updates/.
// 4. Deploys the web app with them (scripts/deploy.mjs).
//
// Signing key: C:\Users\<you>\.tauri\my-notes.key (or TAURI_SIGNING_PRIVATE_KEY_PATH).
// Keep a copy somewhere safe: without it, installed apps cannot be updated any more
// (they would need a new key in tauri.conf.json and a manual reinstall).
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { execSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const SITE = 'https://dbnotes-app.vercel.app'
const [version, ...noteWords] = process.argv.slice(2)
const notes = noteWords.join(' ').trim()

if (!/^\d+\.\d+\.\d+$/.test(version ?? '')) {
  console.error('Usage: npm run release -- <version like 1.2.0> "what changed"')
  process.exit(1)
}

const pkgPath = join(root, 'package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]
  return false
}
if (!newer(version, pkg.version)) {
  console.error(`The new version must be higher than ${pkg.version}.`)
  process.exit(1)
}

const keyPath =
  process.env.TAURI_SIGNING_PRIVATE_KEY_PATH ?? join(homedir(), '.tauri', 'my-notes.key')
if (!existsSync(keyPath)) {
  console.error(`Signing key not found at ${keyPath}.`)
  process.exit(1)
}

// ---------------------------------------------------------------- 1. version everywhere
pkg.version = version
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
const confPath = join(root, 'src-tauri', 'tauri.conf.json')
const conf = JSON.parse(readFileSync(confPath, 'utf8'))
conf.version = version
writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n')
const cargoPath = join(root, 'src-tauri', 'Cargo.toml')
writeFileSync(
  cargoPath,
  readFileSync(cargoPath, 'utf8').replace(/^version = "[^"]+"/m, `version = "${version}"`),
)

// ---------------------------------------------------------------- 2. signed build
execSync('npm run tauri build', {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(keyPath, 'utf8'),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '',
  },
})

// ---------------------------------------------------------------- 3. update files
const bundle = join(root, 'src-tauri', 'target', 'release', 'bundle', 'nsis')
const setup = `${conf.productName}_${version}_x64-setup.exe`
if (!existsSync(join(bundle, setup)) || !existsSync(join(bundle, `${setup}.sig`))) {
  console.error(`Missing ${setup} or its .sig in ${bundle}.`)
  process.exit(1)
}
const out = join(root, 'releases', 'updates')
mkdirSync(out, { recursive: true })
for (const f of readdirSync(out)) rmSync(join(out, f)) // only the latest version is offered
const fileName = `my-notes_${version}_x64-setup.exe`
copyFileSync(join(bundle, setup), join(out, fileName))
const signature = readFileSync(join(bundle, `${setup}.sig`), 'utf8').trim()
writeFileSync(
  join(out, 'latest.json'),
  JSON.stringify(
    {
      version,
      notes,
      pub_date: new Date().toISOString(),
      platforms: { 'windows-x86_64': { signature, url: `${SITE}/updates/${fileName}` } },
    },
    null,
    2,
  ) + '\n',
)
console.log(`\nUpdate files ready in ${out}`)

// ---------------------------------------------------------------- 4. publish
execSync('node scripts/deploy.mjs', { cwd: root, stdio: 'inherit' })
console.log(
  `\nReleased ${version}. Installed apps pick it up within 6 hours (or Settings → Check for updates).`,
)
console.log('Commit the version change: git commit -am "Release ' + version + '"')
