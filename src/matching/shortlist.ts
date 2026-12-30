import type { KeypointAgreement } from './align.ts'

const NEIGHBOURS = 6

export interface PreliminaryEdge {
  readonly a: number
  readonly b: number
  readonly hashDistance: number
  readonly agreement: KeypointAgreement
}

export function shortlist(count: number, edges: readonly PreliminaryEdge[]): PreliminaryEdge[] {
  const byPhoto: PreliminaryEdge[][] = Array.from({ length: count }, () => [])
  for (const edge of edges) {
    byPhoto[edge.a]!.push(edge)
    byPhoto[edge.b]!.push(edge)
  }
  const kept = new Set<PreliminaryEdge>()
  for (const own of byPhoto) {
    for (const edge of own.toSorted((x, y) => y.agreement.inliers - x.agreement.inliers).slice(0, NEIGHBOURS)) kept.add(edge)
    for (const edge of own.toSorted((x, y) => x.hashDistance - y.hashDistance).slice(0, NEIGHBOURS)) kept.add(edge)
  }
  return [...kept]
}
