import { maxWeightMatching } from './max-weight-matching.ts'

export const MATCH_FLOOR = 0.45
export const CONFIDENT_SCORE = 0.65
export const CONFIDENT_DETAIL = 0.3
export const CONFIDENT_MARGIN = 0.1
const DETAIL_WEIGHT = 0.3

export interface ScoredEdge {
  readonly a: number
  readonly b: number
  readonly score: number
  readonly detail: number
}

export interface AutoPair {
  readonly a: number
  readonly b: number
  readonly score: number
  readonly margin: number
  readonly isConfident: boolean
}

export function pairPhotos(count: number, edges: readonly ScoredEdge[]): AutoPair[] {
  const viable = edges.filter((edge) => edge.score >= MATCH_FLOOR)
  const edgeOf = new Map(viable.map((edge) => [edgeKey(edge.a, edge.b), edge]))
  const weighted = viable.map((edge) => ({ a: edge.a, b: edge.b, weight: Math.max(0.01, rankOf(edge) - MATCH_FLOOR + 0.1) ** 2 }))
  return maxWeightMatching(count, weighted).map(([a, b]) => {
    const edge = edgeOf.get(edgeKey(a, b))!
    const margin = rankOf(edge) - strongestRival(edges, edge)
    const isConfident = edge.score >= CONFIDENT_SCORE && edge.detail >= CONFIDENT_DETAIL && margin >= CONFIDENT_MARGIN
    return { a, b, score: edge.score, margin, isConfident }
  })
}

export function rankOf({ score, detail }: Pick<ScoredEdge, 'score' | 'detail'>): number {
  return score + DETAIL_WEIGHT * detail
}

function strongestRival(edges: readonly ScoredEdge[], pair: ScoredEdge): number {
  let strongest = 0
  for (const edge of edges) {
    if (edge === pair) continue
    const touches = edge.a === pair.a || edge.a === pair.b || edge.b === pair.a || edge.b === pair.b
    if (touches) strongest = Math.max(strongest, rankOf(edge))
  }
  return strongest
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}
