import type { ComparedPair } from '../analysis/protocol.ts'
import { pairPhotos } from '../matching/pairing.ts'
import { pairKey } from '../pair-key.ts'
import type { Photo } from '../photos/photo.ts'
import type { ProposedPair } from './board.ts'

export function proposePairs(photos: readonly Photo[], compared: readonly ComparedPair[]): ProposedPair[] {
  const indexOf = new Map(photos.map(({ id }, i) => [id, i]))
  const edges = compared.map(({ a, b, score, detail }) => ({ a: indexOf.get(a)!, b: indexOf.get(b)!, score, detail }))
  return pairPhotos(photos.length, edges).map(({ a, b, isConfident }) => ({ key: pairKey(photos[a]!.id, photos[b]!.id), isConfident }))
}
