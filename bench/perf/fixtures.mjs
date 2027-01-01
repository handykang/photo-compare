import { existsSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { drawSynthetic } from '../../e2e/support/synthetic.mjs'

const PAIRS = 25
const PAGES = 3
const CACHE = path.resolve(import.meta.dirname, '../.cache/album')
const LANDSCAPE = { width: 5800, height: 3869 }
const PORTRAIT = { width: 3869, height: 5800 }

const CHANGES = [
  { brightness: 1.12, contrast: 1.05, saturation: 1.1, warmth: 0.25 },
  { brightness: 1.08, warmth: 0.2, crop: { x: 0.06, y: 0.05, size: 0.88 } },
  { brightness: 0.95, contrast: 1.15, saturation: 0.75, warmth: -0.18 },
  { brightness: 1.1, rotation: 0.02, crop: { x: 0.04, y: 0.04, size: 0.92 } },
  { brightness: 1.05, softness: 1.5, outputScale: 0.7 },
]

const ALBUM = Array.from({ length: PAIRS }, (_, i) => ({
  name: `장면-${String(i + 1).padStart(2, '0')}`,
  seed: 200 + i * 3,
  ...(i % 3 === 2 ? LANDSCAPE : PORTRAIT),
  change: CHANGES[i % CHANGES.length],
}))

const filesOf = ({ name }) => [`${name}.jpg`, `${name}-보정.jpg`].map((file) => path.join(CACHE, file))

export async function albumFiles() {
  const missing = ALBUM.filter((pair) => !filesOf(pair).every(existsSync))
  if (missing.length > 0) await drawMissing(missing)
  return ALBUM.flatMap(filesOf)
}

async function drawMissing(pairs) {
  await mkdir(CACHE, { recursive: true })
  const browser = await chromium.launch()
  const waiting = [...pairs]
  const drawNext = async () => {
    for (let pair = waiting.shift(); pair; pair = waiting.shift()) {
      const photos = await drawSynthetic(browser, ({ createAlbum }, album) => createAlbum(album), [pair])
      await Promise.all(photos.map(async ({ name, buffer }) => {
        const file = path.join(CACHE, name)
        await writeFile(`${file}.part`, buffer)
        await rename(`${file}.part`, file)
      }))
    }
  }
  try {
    await Promise.all(Array.from({ length: PAGES }, drawNext))
  } finally {
    await browser.close()
  }
}

if (import.meta.main) console.log(`${(await albumFiles()).length}장 준비됨`)
