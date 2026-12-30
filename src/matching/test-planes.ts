import { resizeByArea, type Plane } from './plane.ts'
import { createRandom } from './random.ts'
import { applyTransform, transformScale, type SimilarityTransform } from './similarity-transform.ts'

const WIDTH = 768
const HEIGHT = 512

export interface Blob2d {
  x: number
  y: number
  radius: number
  value: number
}

export function sceneBlobs(seed: number, count = 90): Blob2d[] {
  const random = createRandom(seed)
  return Array.from({ length: count }, () => ({
    x: random() * WIDTH,
    y: random() * HEIGHT,
    radius: 8 + random() * 45,
    value: 30 + random() * 200,
  }))
}

export function renderBlobs(blobs: readonly Blob2d[], view: SimilarityTransform = { a: 1, b: 0, tx: 0, ty: 0 }, tone = (v: number) => v): Plane {
  const data = new Float32Array(WIDTH * HEIGHT).fill(tone(120))
  for (const blob of blobs) {
    const [cx, cy] = applyTransform(view, blob.x, blob.y)
    const radius = blob.radius * transformScale(view)
    for (let y = Math.max(0, Math.floor(cy - radius)); y < Math.min(HEIGHT, cy + radius); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius)); x < Math.min(WIDTH, cx + radius); x++) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 < radius ** 2) data[y * WIDTH + x] = tone(blob.value)
      }
    }
  }
  return resizeByArea({ width: WIDTH, height: HEIGHT, data }, WIDTH / 2, HEIGHT / 2)
}

export const SCENE_SIZE = { width: WIDTH * 4, height: HEIGHT * 4 }
