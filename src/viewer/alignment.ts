import type { ComparedPair } from '../analysis/protocol.ts'
import { workingSize } from '../matching/features.ts'
import type { SimilarityTransform } from '../matching/similarity-transform.ts'

export interface Size {
  readonly width: number
  readonly height: number
}

export type Matrix = readonly [a: number, b: number, c: number, d: number, e: number, f: number]

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]
const TRUSTWORTHY_SCORE = 0.3

export function editedToOriginal(compared: ComparedPair | null, original: Size & { id: string }, edited: Size & { id: string }): Matrix {
  if (!compared || compared.score < TRUSTWORTHY_SCORE) return containWithin(original, edited)
  if (compared.a === edited.id) return toFullSize(compared.transform, edited, original)
  return invert(toFullSize(compared.transform, original, edited))
}

export function toFullSize({ a, b, tx, ty }: SimilarityTransform, from: Size, to: Size): Matrix {
  const fromWorking = workingSize(from.width, from.height)
  const toWorking = workingSize(to.width, to.height)
  const fx = from.width / fromWorking.width
  const fy = from.height / fromWorking.height
  const tx1 = to.width / toWorking.width
  const ty1 = to.height / toWorking.height
  return [(a * tx1) / fx, (b * ty1) / fx, (-b * tx1) / fy, (a * ty1) / fy, tx * tx1, ty * ty1]
}

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
}

export function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const determinant = a * d - b * c
  return [d / determinant, -b / determinant, -c / determinant, a / determinant, (c * f - d * e) / determinant, (b * e - a * f) / determinant]
}

export function mapPoint([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] {
  return [a * x + c * y + e, b * x + d * y + f]
}

function containWithin(original: Size, edited: Size): Matrix {
  const scale = Math.min(original.width / edited.width, original.height / edited.height)
  return [scale, 0, 0, scale, (original.width - edited.width * scale) / 2, (original.height - edited.height * scale) / 2]
}
