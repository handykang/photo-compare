import type { Size } from '../geometry.ts'
import { perceptualHash } from './hash.ts'
import { findKeypoints, type Keypoints } from './keypoints.ts'
import { boxBlur, resizeByArea, type Plane } from './plane.ts'

const WORKING_EDGE = 384
export const PYRAMID_FACTORS = [1, 2, 4] as const
const NORMALIZED_UNIT = 32
const CONTRAST_RADIUS = 8
const CONTRAST_FLOOR = 5
const INT8_LIMIT = 127

export interface PhotoFeatures {
  readonly width: number
  readonly height: number
  readonly luma: Plane<Uint8Array>
  readonly pyramid: readonly Plane<Int8Array>[]
  readonly keypoints: Keypoints
  readonly hash: Uint32Array
}

export function workingSize(width: number, height: number): Size {
  const scale = WORKING_EDGE / Math.max(width, height)
  return { width: Math.max(8, Math.round(width * scale)), height: Math.max(8, Math.round(height * scale)) }
}

export function extractFeatures(source: Plane, original: Size): PhotoFeatures {
  const size = workingSize(original.width, original.height)
  const luma = resizeByArea(source, size.width, size.height)
  const normalized = normalizeContrast(luma)
  return {
    width: original.width,
    height: original.height,
    luma: { ...size, data: roundToBytes(boxBlur(luma, 1).data) },
    pyramid: PYRAMID_FACTORS.map((factor) => quantize(shrink(normalized, factor))),
    keypoints: findKeypoints(normalized),
    hash: perceptualHash(luma),
  }
}

function shrink(plane: Plane, factor: number): Plane {
  if (factor === 1) return plane
  const reduced = resizeByArea(plane, Math.round(plane.width / factor), Math.round(plane.height / factor))
  return normalizeContrast(reduced, 0.15)
}

function normalizeContrast(plane: Plane, floor = CONTRAST_FLOOR): Plane {
  const mean = boxBlur(plane, CONTRAST_RADIUS).data
  const squares = boxBlur({ ...plane, data: plane.data.map((v) => v * v) }, CONTRAST_RADIUS).data
  const data = plane.data.map((v, i) => {
    const deviation = Math.sqrt(Math.max(0, squares[i]! - mean[i]! * mean[i]!))
    return (v - mean[i]!) / (deviation + floor)
  })
  return { ...plane, data }
}

function roundToBytes(values: Float32Array): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(values.length)
  for (let i = 0; i < values.length; i++) bytes[i] = Math.round(values[i]!)
  return bytes
}

function quantize({ width, height, data }: Plane): Plane<Int8Array> {
  const clamped = new Int8Array(data.length)
  for (let i = 0; i < data.length; i++) clamped[i] = Math.max(-INT8_LIMIT, Math.min(INT8_LIMIT, Math.round(data[i]! * NORMALIZED_UNIT)))
  return { width, height, data: clamped }
}
