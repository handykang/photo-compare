import { agreeOnKeypoints, alignPhotos, sameFrameTransform, type KeypointAgreement } from './align.ts'
import type { PhotoFeatures } from './features.ts'
import { coverageOf, sampleBilinear, type Plane } from './plane.ts'
import type { SimilarityTransform } from './similarity-transform.ts'

const BLOCK = 16
const MIN_BLOCK_FILL = 0.6
const NOISE_VARIANCE = 8
const TEXTURE_VARIANCE = 60
const TAIL_SHARE = 0.25
const FULL_COVERAGE = 0.85
const RETOUCH_SHIFT = 2
const SAME_FRAME_TOLERANCE = 0.05
const DETAIL_BLOCKS = 3
const OUTSIDE = -1

export interface Comparison {
  readonly score: number
  readonly detail: number
  readonly transform: SimilarityTransform
}

export function comparePhotos(a: PhotoFeatures, b: PhotoFeatures, agreement: KeypointAgreement = agreeOnKeypoints(a.keypoints, b.keypoints)): Comparison {
  const transform = alignPhotos(a, b, agreement)
  const aligned = { transform, ...structuralAgreement(a, b, transform) }
  const sameFrame = sameFrameTransform(a, b)
  if (!sameFrame || !isNearby(a.luma, transform, sameFrame)) return aligned
  const framed = { transform: sameFrame, ...structuralAgreement(a, b, sameFrame) }
  return framed.score >= aligned.score - SAME_FRAME_TOLERANCE
    ? { transform: sameFrame, score: Math.max(framed.score, aligned.score), detail: Math.max(framed.detail, aligned.detail) }
    : aligned
}

function isNearby({ width, height }: Plane<Uint8Array>, x: SimilarityTransform, y: SimilarityTransform): boolean {
  const corners = [[0, 0], [width, 0], [0, height], [width, height]] as const
  return corners.every(([px, py]) => {
    const dx = (x.a - y.a) * px - (x.b - y.b) * py + x.tx - y.tx
    const dy = (x.b - y.b) * px + (x.a - y.a) * py + x.ty - y.ty
    return Math.hypot(dx, dy) < RETOUCH_SHIFT
  })
}

interface Block {
  readonly correlation: number
  readonly weight: number
}

function structuralAgreement(a: PhotoFeatures, b: PhotoFeatures, transform: SimilarityTransform): Pick<Comparison, 'score' | 'detail'> {
  const { warped, inside } = warpOnto(a.luma, b.luma, transform)
  const blocks = correlateBlocks(a.luma, warped)
  if (blocks.length === 0) return { score: 0, detail: 0 }
  const covered = coverageOf(a.luma, b.luma, transform, inside)
  const agreement = (weightedMean(blocks, 1) + weightedMean(blocks, TAIL_SHARE)) / 2
  return { score: Math.max(0, agreement) * Math.min(1, covered / FULL_COVERAGE), detail: mostChangedBlocks(blocks) }
}

function mostChangedBlocks(blocks: Block[]): number {
  const changes = blocks.map(({ correlation, weight }) => (1 - correlation) * weight).toSorted((x, y) => y - x)
  const largest = changes.slice(0, DETAIL_BLOCKS)
  return 1 - largest.reduce((sum, change) => sum + change, 0) / largest.length
}

function weightedMean(blocks: Block[], share: number): number {
  const ordered = blocks.toSorted((x, y) => x.correlation - y.correlation)
  const limit = ordered.reduce((sum, block) => sum + block.weight, 0) * share
  let weight = 0
  let sum = 0
  for (const block of ordered) {
    const taken = Math.min(block.weight, limit - weight)
    sum += block.correlation * taken
    weight += taken
    if (weight >= limit) break
  }
  return weight > 0 ? sum / weight : 0
}

function warpOnto({ width, height }: Plane<Uint8Array>, b: Plane<Uint8Array>, { a: cos, b: sin, tx, ty }: SimilarityTransform) {
  const warped = new Float32Array(width * height).fill(OUTSIDE)
  const right = b.width - 1
  const bottom = b.height - 1
  let inside = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = cos * (x + 0.5) - sin * (y + 0.5) + tx - 0.5
      const v = sin * (x + 0.5) + cos * (y + 0.5) + ty - 0.5
      if (u < 0 || v < 0 || u >= right || v >= bottom) continue
      warped[y * width + x] = sampleBilinear(b, u, v)
      inside++
    }
  }
  return { warped, inside }
}

function correlateBlocks(a: Plane<Uint8Array>, warped: Float32Array): Block[] {
  const blocks: Block[] = []
  const areas = new WarpedAreas(warped, a.width, a.height)
  for (let top = RETOUCH_SHIFT; top + BLOCK + RETOUCH_SHIFT <= a.height; top += BLOCK) {
    for (let left = RETOUCH_SHIFT; left + BLOCK + RETOUCH_SHIFT <= a.width; left += BLOCK) {
      const block = bestLocalBlock(a, warped, areas, left, top)
      if (block) blocks.push(block)
    }
  }
  return blocks
}

class WarpedAreas {
  readonly #stride: number
  readonly #outside: Uint32Array
  readonly #sums: Float64Array
  readonly #squares: Float64Array

  constructor(warped: Float32Array, width: number, height: number) {
    this.#stride = width + 1
    this.#outside = new Uint32Array(this.#stride * (height + 1))
    this.#sums = new Float64Array(this.#outside.length)
    this.#squares = new Float64Array(this.#outside.length)
    for (let y = 0; y < height; y++) {
      let outside = 0
      let sum = 0
      let square = 0
      for (let x = 0; x < width; x++) {
        const value = warped[y * width + x]!
        if (value === OUTSIDE) outside++
        else {
          sum += value
          square += value * value
        }
        const above = y * this.#stride + x + 1
        this.#outside[above + this.#stride] = this.#outside[above]! + outside
        this.#sums[above + this.#stride] = this.#sums[above]! + sum
        this.#squares[above + this.#stride] = this.#squares[above]! + square
      }
    }
  }

  isInside(left: number, top: number, size: number): boolean {
    return this.#within(this.#outside, left, top, size) === 0
  }

  sumOf(left: number, top: number, size: number): number {
    return this.#within(this.#sums, left, top, size)
  }

  squaresOf(left: number, top: number, size: number): number {
    return this.#within(this.#squares, left, top, size)
  }

  #within(table: Uint32Array | Float64Array, left: number, top: number, size: number): number {
    const start = top * this.#stride + left
    const end = start + size * this.#stride
    return table[end + size]! - table[end]! - table[start + size]! + table[start]!
  }
}

function bestLocalBlock(a: Plane<Uint8Array>, warped: Float32Array, areas: WarpedAreas, left: number, top: number): Block | null {
  const reach = BLOCK + 2 * RETOUCH_SHIFT
  return areas.isInside(left - RETOUCH_SHIFT, top - RETOUCH_SHIFT, reach) ? bestFilledBlock(a, warped, areas, left, top) : bestPartialBlock(a, warped, left, top)
}

function bestFilledBlock({ width, data }: Plane<Uint8Array>, warped: Float32Array, areas: WarpedAreas, left: number, top: number): Block {
  const n = BLOCK * BLOCK
  let sa = 0
  let saa = 0
  for (let y = top; y < top + BLOCK; y++) {
    for (let i = y * width + left; i < y * width + left + BLOCK; i++) {
      sa += data[i]!
      saa += data[i]! * data[i]!
    }
  }
  let best: Block | null = null
  for (let dy = -RETOUCH_SHIFT; dy <= RETOUCH_SHIFT; dy++) {
    for (let dx = -RETOUCH_SHIFT; dx <= RETOUCH_SHIFT; dx++) {
      const offset = dy * width + dx
      let sab = 0
      for (let y = top; y < top + BLOCK; y++) {
        const start = y * width + left
        for (let i = start; i < start + BLOCK; i++) sab += data[i]! * warped[i + offset]!
      }
      const block = toBlock(n, sa, areas.sumOf(left + dx, top + dy, BLOCK), saa, areas.squaresOf(left + dx, top + dy, BLOCK), sab)
      if (!best || block.correlation > best.correlation) best = block
    }
  }
  return best!
}

function bestPartialBlock(a: Plane<Uint8Array>, warped: Float32Array, left: number, top: number): Block | null {
  let best: Block | null = null
  for (let dy = -RETOUCH_SHIFT; dy <= RETOUCH_SHIFT; dy++) {
    for (let dx = -RETOUCH_SHIFT; dx <= RETOUCH_SHIFT; dx++) {
      const block = correlatePartialBlock(a, warped, left, top, dy * a.width + dx)
      if (block && (!best || block.correlation > best.correlation)) best = block
    }
  }
  return best
}

function correlatePartialBlock({ width, data }: Plane<Uint8Array>, warped: Float32Array, left: number, top: number, offset: number): Block | null {
  let n = 0
  let sa = 0
  let sb = 0
  let saa = 0
  let sbb = 0
  let sab = 0
  for (let y = top; y < top + BLOCK; y++) {
    for (let i = y * width + left; i < y * width + left + BLOCK; i++) {
      const valueB = warped[i + offset]!
      if (valueB === OUTSIDE) continue
      const valueA = data[i]!
      n++
      sa += valueA
      sb += valueB
      saa += valueA * valueA
      sbb += valueB * valueB
      sab += valueA * valueB
    }
  }
  return n < BLOCK * BLOCK * MIN_BLOCK_FILL ? null : toBlock(n, sa, sb, saa, sbb, sab)
}

function toBlock(n: number, sa: number, sb: number, saa: number, sbb: number, sab: number): Block {
  const varianceA = saa / n - (sa / n) ** 2
  const varianceB = sbb / n - (sb / n) ** 2
  const covariance = sab / n - (sa / n) * (sb / n)
  const texture = Math.max(varianceA, varianceB)
  return {
    correlation: covariance / Math.sqrt((varianceA + NOISE_VARIANCE) * (varianceB + NOISE_VARIANCE)),
    weight: texture / (texture + TEXTURE_VARIANCE),
  }
}
