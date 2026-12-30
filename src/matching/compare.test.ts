import { describe, expect, it } from 'vitest'
import { comparePhotos } from './compare.ts'
import { extractFeatures } from './features.ts'
import { rankOf } from './pairing.ts'
import { renderBlobs, SCENE_SIZE, sceneBlobs } from './test-planes.ts'
import { applyTransform, type SimilarityTransform } from './similarity-transform.ts'

const brighten = (value: number) => 255 * (value / 255) ** 0.7
const featuresOf = (...args: Parameters<typeof renderBlobs>) => extractFeatures(renderBlobs(...args), SCENE_SIZE)

describe('comparePhotos', () => {
  it.each<[string, SimilarityTransform]>([
    ['그대로', { a: 1, b: 0, tx: 0, ty: 0 }],
    ['자르기', { a: 1.2, b: 0, tx: -90, ty: -40 }],
    ['기울기', { a: Math.cos(0.06), b: Math.sin(0.06), tx: 12, ty: -20 }],
    ['뒤집힌 방향', { a: -1, b: 0, tx: 768, ty: 512 }],
  ])('밝기를 바꾸고 %s 한 수정본의 같은 자리를 1픽셀 안에서 찾는다', (_, view) => {
    const blobs = sceneBlobs(7)

    const { score, transform } = comparePhotos(featuresOf(blobs), featuresOf(blobs, view, brighten))

    const misses = [[96, 64], [288, 64], [96, 192], [288, 192]].map(([x, y]) => {
      const [u, v] = applyTransform(transform, x!, y!)
      const [ex, ey] = applyTransform({ ...view, tx: view.tx / 2, ty: view.ty / 2 }, x!, y!)
      return Math.hypot(u - ex, v - ey)
    })
    expect(score).toBeGreaterThan(0.75)
    expect(Math.max(...misses)).toBeLessThan(1)
  })

  it('같은 크기로 색만 바꾼 쌍은 어긋남이 정확히 0이다', () => {
    const blobs = sceneBlobs(3)

    const { transform } = comparePhotos(featuresOf(blobs), featuresOf(blobs, undefined, brighten))

    expect(transform).toEqual({ a: 1, b: 0, tx: 0, ty: 0 })
  })

  it('배경이 같고 인물만 움직인 다른 컷보다 보정본을 높게 본다', () => {
    const blobs = sceneBlobs(11)
    const nextShot = blobs.map((blob, i) => (i > 70 ? { ...blob, x: blob.x + 25 } : blob))
    const original = featuresOf(blobs)

    const edited = comparePhotos(original, featuresOf(blobs, undefined, brighten))
    const other = comparePhotos(original, featuresOf(nextShot))

    expect(rankOf(edited)).toBeGreaterThan(rankOf(other) + 0.1)
  })

  it('다른 장면은 낮게 본다', () => {
    const { score } = comparePhotos(featuresOf(sceneBlobs(1)), featuresOf(sceneBlobs(2)))

    expect(score).toBeLessThan(0.3)
  })
})
