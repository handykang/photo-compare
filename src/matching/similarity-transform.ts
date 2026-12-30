export interface SimilarityTransform {
  readonly a: number
  readonly b: number
  readonly tx: number
  readonly ty: number
}

export function applyTransform({ a, b, tx, ty }: SimilarityTransform, x: number, y: number): [number, number] {
  return [a * x - b * y + tx, b * x + a * y + ty]
}

export function composeTransforms(outer: SimilarityTransform, inner: SimilarityTransform): SimilarityTransform {
  const [tx, ty] = applyTransform(outer, inner.tx, inner.ty)
  return {
    a: outer.a * inner.a - outer.b * inner.b,
    b: outer.b * inner.a + outer.a * inner.b,
    tx,
    ty,
  }
}

export function transformScale({ a, b }: SimilarityTransform): number {
  return Math.hypot(a, b)
}

export function rescaleTransform(transform: SimilarityTransform, factor: number): SimilarityTransform {
  return { ...transform, tx: transform.tx * factor, ty: transform.ty * factor }
}

export function fitTransform(from: Float32Array, to: Float32Array, chosen: ArrayLike<number>): SimilarityTransform | null {
  const n = chosen.length
  let fx = 0
  let fy = 0
  let gx = 0
  let gy = 0
  for (let k = 0; k < n; k++) {
    const i = chosen[k]! * 2
    fx += from[i]! / n
    fy += from[i + 1]! / n
    gx += to[i]! / n
    gy += to[i + 1]! / n
  }
  let dot = 0
  let cross = 0
  let spread = 0
  for (let k = 0; k < n; k++) {
    const i = chosen[k]! * 2
    const x = from[i]! - fx
    const y = from[i + 1]! - fy
    const u = to[i]! - gx
    const v = to[i + 1]! - gy
    dot += x * u + y * v
    cross += x * v - y * u
    spread += x * x + y * y
  }
  if (spread < 1) return null
  const a = dot / spread
  const b = cross / spread
  return { a, b, tx: gx - a * fx + b * fy, ty: gy - b * fx - a * fy }
}
