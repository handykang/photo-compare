import type { Size } from '../geometry.ts'

const START_OF_IMAGE = 0xffd8
const FIRST_FRAME = 0xc0
const LAST_FRAME = 0xcf
const TABLES_BETWEEN_FRAMES = new Set([0xc4, 0xc8, 0xcc])
const START_OF_SCAN = 0xda

export function jpegSizeOf(bytes: ArrayBuffer): Size | null {
  const view = new DataView(bytes)
  if (view.byteLength < 4 || view.getUint16(0) !== START_OF_IMAGE) return null
  let at = 2
  while (at + 9 <= view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null
    const marker = view.getUint8(at + 1)
    if (marker === 0xff) {
      at++
      continue
    }
    if (marker === START_OF_SCAN) return null
    const isFrame = marker >= FIRST_FRAME && marker <= LAST_FRAME && !TABLES_BETWEEN_FRAMES.has(marker)
    if (isFrame) return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) }
    at += 2 + view.getUint16(at + 2)
  }
  return null
}
