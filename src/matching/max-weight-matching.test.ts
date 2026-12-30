import { describe, expect, it } from 'vitest'
import { maxWeightMatching, type WeightedEdge } from './max-weight-matching.ts'
import { createRandom } from './random.ts'

describe('maxWeightMatching', () => {
  it.each([1, 2, 3, 4, 5, 6])('무작위 그래프에서 모든 경우를 따져 본 최댓값과 같다 (seed %i)', (seed) => {
    const random = createRandom(seed)
    const gaps = Array.from({ length: 150 }, () => {
      const { count, edges } = randomGraph(random)

      const matched = maxWeightMatching(count, edges)

      return bestTotal(count, edges) - totalOf(matched, edges)
    })

    expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(1e-5)
  })

  it('한 장을 두 번 쓰지 않는다', () => {
    const random = createRandom(99)
    const count = 60
    const edges = completeEdges(count, () => random())

    const used = maxWeightMatching(count, edges).flat()

    expect(new Set(used).size).toBe(used.length)
    expect(used).toHaveLength(count)
  })

  it('가장 비슷한 짝부터 고르면 손해인 경우 전체 합이 큰 쪽을 고른다', () => {
    const edges = [
      { a: 0, b: 1, weight: 0.9 },
      { a: 1, b: 2, weight: 1 },
      { a: 2, b: 3, weight: 0.9 },
    ]

    const matched = maxWeightMatching(4, edges).map((pair) => pair.toSorted((x, y) => x - y))

    expect(matched.toSorted((x, y) => x[0]! - y[0]!)).toEqual([[0, 1], [2, 3]])
  })

  it.each([0, 1, 5])('이을 것이 없으면 빈 결과다 (%i장)', (count) => {
    expect(maxWeightMatching(count, [])).toEqual([])
  })
})

function randomGraph(random: () => number) {
  const count = 3 + Math.floor(random() * 6)
  const density = 0.3 + random() * 0.7
  return { count, edges: completeEdges(count, () => Math.ceil(random() * 20) / 20).filter(() => random() < density) }
}

function completeEdges(count: number, weight: () => number): WeightedEdge[] {
  return Array.from({ length: count }, (_, a) => Array.from({ length: count - a - 1 }, (__, k) => ({ a, b: a + k + 1, weight: weight() }))).flat()
}

function totalOf(pairs: [number, number][], edges: WeightedEdge[]): number {
  return pairs.reduce((sum, [a, b]) => sum + edges.find((edge) => (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a))!.weight, 0)
}

function bestTotal(count: number, edges: WeightedEdge[]): number {
  const search = (from: number, used: number): number => {
    if (from === edges.length) return 0
    const { a, b, weight } = edges[from]!
    const mask = (1 << a) | (1 << b)
    const skipped = search(from + 1, used)
    return used & mask ? skipped : Math.max(skipped, weight + search(from + 1, used | mask))
  }
  return count === 0 ? 0 : search(0, 0)
}
