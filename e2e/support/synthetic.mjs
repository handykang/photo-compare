import path from 'node:path'
import { build } from 'vite'

const ENTRY = path.resolve(import.meta.dirname, '../../bench/synthetic-cases.ts')

let bundled
const bundle = () => (bundled ??= build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, minify: false, lib: { entry: ENTRY, formats: ['iife'], name: 'synthetic' } },
}).then(([{ output }]) => output[0].code))

export async function drawSynthetic(browser, draw, argument) {
  const page = await browser.newPage()
  try {
    await page.goto('about:blank')
    await page.addScriptTag({ content: await bundle() })
    const drawn = await page.evaluate(
      async ([source, input]) => {
        const photos = await new Function('synthetic', 'input', `return (${source})(synthetic, input)`)(window.synthetic, input)
        return Promise.all(photos.map(async ({ name, blob }) => {
          const bytes = new Uint8Array(await blob.arrayBuffer())
          let binary = ''
          for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
          return { name, base64: btoa(binary) }
        }))
      },
      [draw.toString(), argument],
    )
    return drawn.map(({ name, base64 }) => ({ name, mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64') }))
  } finally {
    await page.close()
  }
}

export function withOrientation(jpeg, orientation) {
  const tiff = Buffer.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0])
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])
  const header = Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff])
  return Buffer.concat([jpeg.subarray(0, 2), header, body, jpeg.subarray(2)])
}
