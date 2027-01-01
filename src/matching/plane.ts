import type { Size } from '../geometry.ts'
import type { SimilarityTransform } from './similarity-transform.ts'

export interface Plane<Data extends Uint8Array | Int8Array | Float32Array = Float32Array> extends Size {
  readonly data: Data
}

const LUMA_RED = 0.299
const LUMA_GREEN = 0.587
const LUMA_BLUE = 0.114

export function lumaFromRgba(rgba: Uint8ClampedArray, width: number, height: number): Plane {
  const data = new Float32Array(width * height)
  for (let i = 0, p = 0; i < data.length; i++, p += 4) {
    data[i] = LUMA_RED * rgba[p]! + LUMA_GREEN * rgba[p + 1]! + LUMA_BLUE * rgba[p + 2]!
  }
  return { width, height, data }
}

export function resizeByArea(source: Plane, width: number, height: number): Plane {
  const columns = areaWeights(source.width, width)
  const rows = areaWeights(source.height, height)
  const narrowed = new Float32Array(width * source.height)
  for (let y = 0; y < source.height; y++) {
    for (let x = 0; x < width; x++) {
      const { start, weights } = columns[x]!
      let sum = 0
      for (let k = 0; k < weights.length; k++) sum += source.data[y * source.width + start + k]! * weights[k]!
      narrowed[y * width + x] = sum
    }
  }
  const data = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const { start, weights } = rows[y]!
    for (let k = 0; k < weights.length; k++) {
      const weight = weights[k]!
      const from = (start + k) * width
      for (let x = 0; x < width; x++) data[y * width + x]! += narrowed[from + x]! * weight
    }
  }
  return { width, height, data }
}

export function boxBlur(source: Plane, radius: number): Plane {
  return blurColumns(blurRows(source, radius), radius)
}

export function sampleBilinear(plane: Plane<Uint8Array | Int8Array>, x: number, y: number): number {
  const { width, data } = plane
  const x0 = Math.trunc(x)
  const y0 = Math.trunc(y)
  const fx = x - x0
  const fy = y - y0
  const i = y0 * width + x0
  const top = data[i]! + (data[i + 1]! - data[i]!) * fx
  const bottom = data[i + width]! + (data[i + width + 1]! - data[i + width]!) * fx
  return top + (bottom - top) * fy
}

export function coverageOf(a: Size, b: Size, { a: cos, b: sin }: SimilarityTransform, insidePixels: number): number {
  const scale = Math.hypot(cos, sin)
  return Math.max(insidePixels / (a.width * a.height), (insidePixels * scale * scale) / (b.width * b.height))
}

function areaWeights(from: number, to: number) {
  const ratio = from / to
  return Array.from({ length: to }, (_, i) => {
    const left = i * ratio
    const right = Math.min(from, (i + 1) * ratio)
    const start = Math.floor(left)
    const end = Math.min(from, Math.ceil(right))
    const weights = Array.from({ length: end - start }, (__, k) => {
      const covered = Math.min(right, start + k + 1) - Math.max(left, start + k)
      return covered / (right - left)
    })
    return { start, weights }
  })
}

function blurRows({ width, height, data }: Plane, radius: number): Plane {
  const out = new Float32Array(data.length)
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = 0
    for (let x = 0; x < Math.min(radius, width); x++) sum += data[row + x]!
    let count = Math.min(radius, width)
    for (let x = 0; x < width; x++) {
      if (x + radius < width) {
        sum += data[row + x + radius]!
        count++
      }
      if (x - radius - 1 >= 0) {
        sum -= data[row + x - radius - 1]!
        count--
      }
      out[row + x] = sum / count
    }
  }
  return { width, height, data: out }
}

function blurColumns({ width, height, data }: Plane, radius: number): Plane {
  const out = new Float32Array(data.length)
  const sums = new Float32Array(width)
  let count = Math.min(radius, height)
  for (let y = 0; y < count; y++) for (let x = 0; x < width; x++) sums[x]! += data[y * width + x]!
  for (let y = 0; y < height; y++) {
    const entering = y + radius
    const leaving = y - radius - 1
    if (entering < height) {
      for (let x = 0; x < width; x++) sums[x]! += data[entering * width + x]!
      count++
    }
    if (leaving >= 0) {
      for (let x = 0; x < width; x++) sums[x]! -= data[leaving * width + x]!
      count--
    }
    for (let x = 0; x < width; x++) out[y * width + x] = sums[x]! / count
  }
  return { width, height, data: out }
}
