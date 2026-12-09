// Makes the iPhone app's icon and splash screens from public/favicon.svg, in the layout
// Capacitor's asset tool expects (docs/NATIVE.md): `npx @capacitor/assets generate --ios`.
//   assets/icon-only.png    1024×1024, square corners and no transparency (Apple rounds it)
//   assets/splash.png       2732×2732, the icon in the middle on the light background
//   assets/splash-dark.png  2732×2732, the same on black
// Run: node scripts/store-assets.mjs
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = new URL('../', import.meta.url)
const svg = await readFile(new URL('public/favicon.svg', root), 'utf8')
await mkdir(new URL('assets/', root), { recursive: true })

// Full-bleed for the store icon: drop the rounded corners, keep the gradient to the edges.
const square = svg.replace(/<rect([^>]*?) rx="\d+"/, '<rect$1')
await sharp(Buffer.from(square), { density: 1024 })
  .resize(1024, 1024)
  .flatten({ background: '#0f766e' })
  .png()
  .toFile(fileURLToPath(new URL('assets/icon-only.png', root)))

// Splash: the rounded icon, 600px across, centred.
const mark = await sharp(Buffer.from(svg), { density: 600 }).resize(600, 600).png().toBuffer()
for (const [name, background] of [
  ['splash.png', '#F2F2F7'],
  ['splash-dark.png', '#000000'],
]) {
  await sharp({ create: { width: 2732, height: 2732, channels: 3, background } })
    .composite([{ input: mark, gravity: 'center' }])
    .png()
    .toFile(fileURLToPath(new URL(`assets/${name}`, root)))
}

console.log('Made assets/icon-only.png, assets/splash.png and assets/splash-dark.png')
