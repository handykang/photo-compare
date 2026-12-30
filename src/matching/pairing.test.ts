import { describe, expect, it } from 'vitest'
import { pairPhotos } from './pairing.ts'

const edge = (a: number, b: number, score: number, detail = 0.6) => ({ a, b, score, detail })

describe('pairPhotos', () => {
  it('점수가 높고 경쟁 후보가 멀면 확정한다', () => {
    const [pair] = pairPhotos(3, [edge(0, 1, 0.85), edge(0, 2, 0.4)])

    expect(pair).toMatchObject({ a: expect.any(Number), isConfident: true })
  })

  it.each([
    ['점수가 낮은', [edge(0, 1, 0.6)]],
    ['일부가 크게 다른', [edge(0, 1, 0.8, 0.1)]],
    ['1위와 2위가 비슷한', [edge(0, 1, 0.85), edge(0, 2, 0.82)]],
    ['상대편에 비슷한 후보가 있는', [edge(0, 1, 0.85), edge(1, 2, 0.82)]],
  ])('%s 짝은 확인 필요로 둔다', (_, edges) => {
    const [pair] = pairPhotos(3, edges)

    expect(pair).toMatchObject({ isConfident: false })
  })

  it('비슷한 후보가 없는 사진은 짝을 만들지 않는다', () => {
    expect(pairPhotos(3, [edge(0, 1, 0.3), edge(1, 2, 0)])).toEqual([])
  })

  it('뚜렷한 짝 하나를 애매한 짝 둘과 바꾸지 않는다', () => {
    const pairs = pairPhotos(4, [edge(0, 1, 0.5, 0), edge(1, 2, 0.95, 0.9), edge(2, 3, 0.5, 0)])

    expect(pairs.map(({ a, b }) => [a, b].toSorted())).toEqual([[1, 2]])
  })
})
