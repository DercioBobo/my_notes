// Generates every app icon (PWA, iPhone, favicon, Tauri source) from one SVG design.
// Run: npm run icons   (then for the desktop app: npx tauri icon src-tauri/app-icon.png)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** @param {{ rounded: boolean }} opts */
function iconSvg({ rounded }) {
  const radius = rounded ? 230 : 0
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3A9BFF"/>
      <stop offset="1" stop-color="#007AFF"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="24" flood-color="#003A80" flood-opacity="0.28"/>
    </filter>
  </defs>
  <rect width="1024" height="1024" rx="${radius}" fill="url(#bg)"/>
  <g filter="url(#shadow)">
    <rect x="262" y="226" width="500" height="572" rx="76" fill="#FFFFFF"/>
  </g>
  <circle cx="366" cy="374" r="42" fill="#007AFF"/>
  <path d="M346 375 l15 15 l27 -30" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="436" y="360" width="246" height="28" rx="14" fill="#CFE3FB"/>
  <circle cx="366" cy="512" r="36" fill="none" stroke="#B9CDE6" stroke-width="12"/>
  <rect x="436" y="498" width="206" height="28" rx="14" fill="#E3ECF7"/>
  <circle cx="366" cy="650" r="36" fill="none" stroke="#B9CDE6" stroke-width="12"/>
  <rect x="436" y="636" width="230" height="28" rx="14" fill="#E3ECF7"/>
</svg>`
}

const rounded = Buffer.from(iconSvg({ rounded: true }))
const square = Buffer.from(iconSvg({ rounded: false }))

/** @type {[Buffer, number, string][]} */
const outputs = [
  [rounded, 64, 'public/pwa-64x64.png'],
  [rounded, 192, 'public/pwa-192x192.png'],
  [rounded, 512, 'public/pwa-512x512.png'],
  // Full-bleed versions: the OS applies its own mask.
  [square, 512, 'public/maskable-icon-512x512.png'],
  [square, 180, 'public/apple-touch-icon-180x180.png'],
  [rounded, 1024, 'src-tauri/app-icon.png'],
  [rounded, 32, 'src-tauri/tray-icon.png'],
]

for (const [svg, size, file] of outputs) {
  const out = resolve(root, file)
  mkdirSync(dirname(out), { recursive: true })
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(out)
  console.log('wrote', file)
}

writeFileSync(resolve(root, 'public/favicon.svg'), iconSvg({ rounded: true }))
console.log('wrote public/favicon.svg')
