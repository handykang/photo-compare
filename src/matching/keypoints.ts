import { boxBlur, resizeByArea, type Plane } from './plane.ts'
import { createRandom } from './random.ts'

const LEVELS = [
  { scale: 1, limit: 130 },
  { scale: Math.SQRT1_2, limit: 80 },
  { scale: 0.5, limit: 50 },
] as const
const PATCH_MARGIN = 16
const ORIENTATION_RADIUS = 11
const PATTERN_RADIUS = 13
const CELL_SIZE = 24
const KEYPOINTS_PER_CELL = 3
const PATTERN_SEED = 20260101
const MIN_CORNER_STRENGTH = 0.02
export const DESCRIPTOR_BITS = 256
export const DESCRIPTOR_WORDS = DESCRIPTOR_BITS / 32

export interface Keypoints {
  readonly points: Float32Array
  readonly descriptors: Uint32Array
}

const PATTERN = createPattern()

export function findKeypoints(normalized: Plane): Keypoints {
  const points: number[] = []
  const descriptors: number[] = []
  for (const { scale, limit } of LEVELS) {
    const width = Math.round(normalized.width * scale)
    const height = Math.round(normalized.height * scale)
    if (Math.min(width, height) <= PATCH_MARGIN * 2 + 4) continue
    const level = scale === 1 ? normalized : resizeByArea(normalized, width, height)
    const smooth = boxBlur(level, 2)
    for (const { x, y } of findCorners(level, limit)) {
      points.push(((x + 0.5) * normalized.width) / width, ((y + 0.5) * normalized.height) / height)
      descriptors.push(...describe(smooth, x, y))
    }
  }
  return { points: Float32Array.from(points), descriptors: Uint32Array.from(descriptors) }
}

interface Corner {
  readonly x: number
  readonly y: number
  readonly strength: number
}

function findCorners(level: Plane, limit: number): Corner[] {
  const strength = cornerStrength(level)
  const { width, height } = level
  const corners: Corner[] = []
  for (let y = PATCH_MARGIN; y < height - PATCH_MARGIN; y++) {
    for (let x = PATCH_MARGIN; x < width - PATCH_MARGIN; x++) {
      const value = strength[y * width + x]!
      if (value > MIN_CORNER_STRENGTH && isLocalPeak(strength, width, x, y, value)) corners.push({ x, y, strength: value })
    }
  }
  corners.sort((a, b) => b.strength - a.strength)
  const perCell = new Map<number, number>()
  const kept: Corner[] = []
  for (const corner of corners) {
    const cell = Math.floor(corner.y / CELL_SIZE) * 1000 + Math.floor(corner.x / CELL_SIZE)
    const used = perCell.get(cell) ?? 0
    if (used >= KEYPOINTS_PER_CELL) continue
    perCell.set(cell, used + 1)
    kept.push(corner)
    if (kept.length === limit) break
  }
  return kept
}

function cornerStrength(level: Plane): Float32Array {
  const { width, height, data } = level
  const xx = new Float32Array(data.length)
  const yy = new Float32Array(data.length)
  const xy = new Float32Array(data.length)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const gx = (data[i + 1]! - data[i - 1]!) / 2
      const gy = (data[i + width]! - data[i - width]!) / 2
      xx[i] = gx * gx
      yy[i] = gy * gy
      xy[i] = gx * gy
    }
  }
  const sxx = boxBlur({ width, height, data: xx }, 2).data
  const syy = boxBlur({ width, height, data: yy }, 2).data
  const sxy = boxBlur({ width, height, data: xy }, 2).data
  return sxx.map((a, i) => (a + syy[i]!) / 2 - Math.hypot((a - syy[i]!) / 2, sxy[i]!))
}

function isLocalPeak(strength: Float32Array, width: number, x: number, y: number, value: number): boolean {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) if (strength[(y + dy) * width + x + dx]! > value) return false
  }
  return true
}

function describe(smooth: Plane, x: number, y: number): Uint32Array {
  const { width, data } = smooth
  const angle = orientation(smooth, x, y)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const valueAt = (px: number, py: number) =>
    data[(y + Math.round(px * sin + py * cos)) * width + x + Math.round(px * cos - py * sin)]!
  const words = new Uint32Array(DESCRIPTOR_WORDS)
  for (let bit = 0; bit < DESCRIPTOR_BITS; bit++) {
    const p = bit * 4
    if (valueAt(PATTERN[p]!, PATTERN[p + 1]!) < valueAt(PATTERN[p + 2]!, PATTERN[p + 3]!)) words[bit >> 5]! |= 1 << (bit & 31)
  }
  return words
}

function orientation({ width, data }: Plane, x: number, y: number): number {
  let mx = 0
  let my = 0
  for (let dy = -ORIENTATION_RADIUS; dy <= ORIENTATION_RADIUS; dy++) {
    for (let dx = -ORIENTATION_RADIUS; dx <= ORIENTATION_RADIUS; dx++) {
      if (dx * dx + dy * dy > ORIENTATION_RADIUS * ORIENTATION_RADIUS) continue
      const value = data[(y + dy) * width + x + dx]!
      mx += dx * value
      my += dy * value
    }
  }
  return Math.atan2(my, mx)
}

function createPattern(): Float32Array {
  const random = createRandom(PATTERN_SEED)
  const pattern = new Float32Array(DESCRIPTOR_BITS * 4)
  for (let i = 0; i < pattern.length; i += 2) {
    const radius = Math.sqrt(random()) * PATTERN_RADIUS
    const angle = random() * Math.PI * 2
    pattern[i] = radius * Math.cos(angle)
    pattern[i + 1] = radius * Math.sin(angle)
  }
  return pattern
}
