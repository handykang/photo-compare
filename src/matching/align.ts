import { PYRAMID_FACTORS, type PhotoFeatures } from './features.ts'
import { hammingDistance } from './hash.ts'
import { DESCRIPTOR_WORDS, type Keypoints } from './keypoints.ts'
import { sampleBilinear, type Plane } from './plane.ts'
import { createRandom } from './random.ts'
import { composeTransforms, fitTransform, rescaleTransform, transformScale, type SimilarityTransform } from './similarity-transform.ts'

const MAX_DESCRIPTOR_DISTANCE = 84
const RANSAC_ROUNDS = 160
const INLIER_DISTANCE = 4
const MIN_INLIERS = 5
const MAX_SCALE = 2.5
const RESIDUAL_SCALE = 26
const CONVERGED_SHIFT = 0.01

export interface KeypointAgreement {
  readonly inliers: number
  readonly transform: SimilarityTransform | null
}

export function agreeOnKeypoints(a: Keypoints, b: Keypoints): KeypointAgreement {
  const { from, to } = mutualMatches(a, b)
  const count = from.length / 2
  if (count < MIN_INLIERS) return { inliers: 0, transform: null }
  const random = createRandom(count)
  const sample = new Uint16Array(2)
  let best: number[] = []
  for (let round = 0; round < RANSAC_ROUNDS; round++) {
    sample[0] = Math.floor(random() * count)
    sample[1] = Math.floor(random() * count)
    if (sample[0] === sample[1]) continue
    const candidate = fitTransform(from, to, sample)
    if (!candidate || !isPlausibleScale(candidate)) continue
    const inliers = inliersOf(candidate, from, to)
    if (inliers.length > best.length) best = inliers
  }
  if (best.length < MIN_INLIERS) return { inliers: best.length, transform: null }
  const refined = fitTransform(from, to, best)
  return { inliers: best.length, transform: refined && isPlausibleScale(refined) ? refined : null }
}

export function alignPhotos(a: PhotoFeatures, b: PhotoFeatures, agreement: KeypointAgreement): SimilarityTransform {
  const centered = refine(a, b, centeredTransform(a.luma, b.luma), 2, 10)
  const candidates = [centered]
  if (agreement.transform) candidates.push(agreement.transform)
  const [best] = candidates
    .map((transform) => refine(a, b, transform, 1, 7))
    .map((transform) => ({ transform, correlation: correlationAt(a.pyramid[1]!, b.pyramid[1]!, transform, 1) }))
    .toSorted((x, y) => y.correlation - x.correlation)
  return refine(a, b, best!.transform, 0, 5)
}

export function sameFrameTransform(a: PhotoFeatures, b: PhotoFeatures): SimilarityTransform | null {
  const hasSameShape = Math.abs(a.width * b.height - a.height * b.width) <= Math.max(a.width, a.height, b.width, b.height)
  return hasSameShape ? centeredTransform(a.luma, b.luma) : null
}

function mutualMatches(a: Keypoints, b: Keypoints) {
  const countA = a.points.length / 2
  const countB = b.points.length / 2
  const bestForB = new Int16Array(countB).fill(-1)
  const distanceForB = new Uint16Array(countB).fill(MAX_DESCRIPTOR_DISTANCE)
  const bestForA = new Int16Array(countA).fill(-1)
  for (let i = 0; i < countA; i++) {
    let nearest = MAX_DESCRIPTOR_DISTANCE
    for (let j = 0; j < countB; j++) {
      const distance = hammingDistance(a.descriptors, b.descriptors, i * DESCRIPTOR_WORDS, j * DESCRIPTOR_WORDS, DESCRIPTOR_WORDS)
      if (distance < nearest) {
        nearest = distance
        bestForA[i] = j
      }
      if (distance < distanceForB[j]!) {
        distanceForB[j] = distance
        bestForB[j] = i
      }
    }
  }
  const from: number[] = []
  const to: number[] = []
  for (let i = 0; i < countA; i++) {
    const j = bestForA[i]!
    if (j < 0 || bestForB[j] !== i) continue
    from.push(a.points[i * 2]!, a.points[i * 2 + 1]!)
    to.push(b.points[j * 2]!, b.points[j * 2 + 1]!)
  }
  return { from: Float32Array.from(from), to: Float32Array.from(to) }
}

function isPlausibleScale(transform: SimilarityTransform): boolean {
  const scale = transformScale(transform)
  return scale > 1 / MAX_SCALE && scale < MAX_SCALE
}

function inliersOf({ a, b, tx, ty }: SimilarityTransform, from: Float32Array, to: Float32Array): number[] {
  const inliers: number[] = []
  for (let i = 0; i < from.length; i += 2) {
    const dx = a * from[i]! - b * from[i + 1]! + tx - to[i]!
    const dy = b * from[i]! + a * from[i + 1]! + ty - to[i + 1]!
    if (dx * dx + dy * dy < INLIER_DISTANCE * INLIER_DISTANCE) inliers.push(i / 2)
  }
  return inliers
}

interface Size {
  readonly width: number
  readonly height: number
}

function centeredTransform(a: Size, b: Size): SimilarityTransform {
  const scale = Math.sqrt((b.width * b.height) / (a.width * a.height))
  return { a: scale, b: 0, tx: b.width / 2 - (scale * a.width) / 2, ty: b.height / 2 - (scale * a.height) / 2 }
}

function refine(a: PhotoFeatures, b: PhotoFeatures, start: SimilarityTransform, level: number, rounds: number): SimilarityTransform {
  const factor = PYRAMID_FACTORS[level]!
  let current = rescaleTransform(start, 1 / factor)
  for (let round = 0; round < rounds; round++) {
    const step = alignmentStep(a.pyramid[level]!, b.pyramid[level]!, current, level === 0 ? 2 : 1)
    if (!step) break
    const next = composeTransforms(current, step.transform)
    if (!isPlausibleScale(next)) break
    current = next
    if (step.shift < CONVERGED_SHIFT) break
  }
  return rescaleTransform(current, factor)
}

function alignmentStep(a: Plane<Int8Array>, b: Plane<Int8Array>, transform: SimilarityTransform, stride: number) {
  const normal = new Float64Array(16)
  const right = new Float64Array(4)
  const cx = a.width / 2
  const cy = a.height / 2
  const jacobian = new Float64Array(4)
  let used = 0
  for (let y = 1; y < a.height - 1; y += stride) {
    for (let x = 1; x < a.width - 1; x += stride) {
      const px = x + 0.5
      const py = y + 0.5
      const u = transform.a * px - transform.b * py + transform.tx - 0.5
      const v = transform.b * px + transform.a * py + transform.ty - 0.5
      if (u < 0 || v < 0 || u >= b.width - 1 || v >= b.height - 1) continue
      const i = y * a.width + x
      const gx = (a.data[i + 1]! - a.data[i - 1]!) / 2
      const gy = (a.data[i + a.width]! - a.data[i - a.width]!) / 2
      const residual = sampleBilinear(b, u, v) - a.data[i]!
      const ratio = residual / RESIDUAL_SCALE
      const weight = 1 / (1 + ratio * ratio)
      const rx = px - cx
      const ry = py - cy
      jacobian[0] = gx * rx + gy * ry
      jacobian[1] = gy * rx - gx * ry
      jacobian[2] = gx
      jacobian[3] = gy
      for (let r = 0; r < 4; r++) {
        const scaled = jacobian[r]! * weight
        right[r]! -= scaled * residual
        for (let c = r; c < 4; c++) normal[r * 4 + c]! += scaled * jacobian[c]!
      }
      used++
    }
  }
  if (used < 64) return null
  const solved = solveSymmetric(normal, right)
  if (!solved) return null
  const [da, db, dx, dy] = solved as [number, number, number, number]
  const step = { a: 1 + da, b: db, tx: dx - da * cx + db * cy, ty: dy - db * cx - da * cy }
  return { transform: step, shift: Math.abs(dx) + Math.abs(dy) + (Math.abs(da) + Math.abs(db)) * cx }
}

function solveSymmetric(upper: Float64Array, right: Float64Array): number[] | null {
  const m = Array.from({ length: 4 }, (_, r) => [
    ...Array.from({ length: 4 }, (__, c) => upper[Math.min(r, c) * 4 + Math.max(r, c)]! + (r === c ? 1e-3 : 0)),
    right[r]!,
  ])
  for (let col = 0; col < 4; col++) {
    let pivot = col
    for (let r = col + 1; r < 4; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r
    if (Math.abs(m[pivot]![col]!) < 1e-9) return null
    ;[m[col], m[pivot]] = [m[pivot]!, m[col]!]
    for (let r = 0; r < 4; r++) {
      if (r === col) continue
      const factor = m[r]![col]! / m[col]![col]!
      for (let c = col; c < 5; c++) m[r]![c]! -= factor * m[col]![c]!
    }
  }
  return m.map((row, r) => row[4]! / row[r]!)
}

function correlationAt(a: Plane<Int8Array>, b: Plane<Int8Array>, fullTransform: SimilarityTransform, level: number): number {
  const transform = rescaleTransform(fullTransform, 1 / PYRAMID_FACTORS[level]!)
  let dot = 0
  let energyA = 1
  let energyB = 1
  let inside = 0
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const u = transform.a * (x + 0.5) - transform.b * (y + 0.5) + transform.tx - 0.5
      const v = transform.b * (x + 0.5) + transform.a * (y + 0.5) + transform.ty - 0.5
      if (u < 0 || v < 0 || u >= b.width - 1 || v >= b.height - 1) continue
      const valueA = a.data[y * a.width + x]!
      const valueB = sampleBilinear(b, u, v)
      dot += valueA * valueB
      energyA += valueA * valueA
      energyB += valueB * valueB
      inside++
    }
  }
  const scale = transformScale(transform)
  const covered = Math.max(inside / (a.width * a.height), (inside * scale * scale) / (b.width * b.height))
  return (dot / Math.sqrt(energyA * energyB)) * Math.min(1, covered)
}
