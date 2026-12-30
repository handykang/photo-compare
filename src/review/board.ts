import type { ComparedPair } from '../analysis/protocol.ts'
import { pairPhotos } from '../matching/pairing.ts'
import type { Photo } from '../photos/photo.ts'
import { isPinned, mergeRecords, pairKey, photoIdsOf, type ReviewRecords, type Verdict } from './records.ts'
import { guessRoles, type RoleEvidence } from './roles.ts'

export interface ProposedPair {
  readonly key: string
  readonly isConfident: boolean
}

export interface BoardPair {
  readonly key: string
  readonly original: Photo
  readonly edited: Photo
  readonly roles: RoleEvidence | 'chosen'
  readonly needsCheck: boolean
  readonly verdict: Verdict | null
  readonly memo: string
}

export interface Board {
  readonly pairs: readonly BoardPair[]
  readonly unmatched: readonly Photo[]
}

const byName = new Intl.Collator('ko', { numeric: true })

export function proposePairs(photos: readonly Photo[], compared: readonly ComparedPair[]): ProposedPair[] {
  const indexOf = new Map(photos.map(({ id }, i) => [id, i]))
  const edges = compared.map(({ a, b, score, detail }) => ({ a: indexOf.get(a)!, b: indexOf.get(b)!, score, detail }))
  return pairPhotos(photos.length, edges).map(({ a, b, isConfident }) => ({ key: pairKey(photos[a]!.id, photos[b]!.id), isConfident }))
}

export function buildBoard(photos: readonly Photo[], proposed: readonly ProposedPair[], records: ReviewRecords): Board {
  const photoOf = new Map(photos.map((photo) => [photo.id, photo]))
  const taken = new Set<string>()
  const pairs: BoardPair[] = []
  const add = (key: string, needsCheck: boolean) => {
    const [first, second] = photoIdsOf(key).map((id) => photoOf.get(id))
    if (!first || !second || taken.has(first.id) || taken.has(second.id)) return
    taken.add(first.id).add(second.id)
    pairs.push(toBoardPair(key, first, second, needsCheck, records))
  }
  for (const [key, record] of Object.entries(records)) if (isPinned(record)) add(key, false)
  const confident = new Set(proposed.filter(({ isConfident }) => isConfident).map(({ key }) => key))
  for (const [key, { link, memo }] of Object.entries(records)) if (memo && link !== 'split') add(key, !confident.has(key))
  for (const { key, isConfident } of proposed) if (records[key]?.link !== 'split') add(key, !isConfident)
  return {
    pairs: pairs.toSorted((x, y) => byName.compare(x.original.file.name, y.original.file.name)),
    unmatched: photos.filter(({ id }) => !taken.has(id)).toSorted((x, y) => byName.compare(x.file.name, y.file.name)),
  }
}

export function joinPhotos(board: Board, records: ReviewRecords, a: string, b: string): ReviewRecords {
  const key = pairKey(a, b)
  const known = new Set([...board.pairs.map((pair) => pair.key), ...Object.keys(records)])
  const released = [...known].filter((other) => other !== key && photoIdsOf(other).some((id) => id === a || id === b))
  const releases = Object.fromEntries(released.map((other) => [other, { link: 'split' as const }]))
  return mergeRecords(records, { ...releases, [key]: { link: 'joined' } })
}

export function swapRoles(records: ReviewRecords, pairs: readonly BoardPair[]): ReviewRecords {
  return mergeRecords(records, Object.fromEntries(pairs.map(({ key, edited }) => [key, { originalId: edited.id }])))
}

function toBoardPair(key: string, first: Photo, second: Photo, needsCheck: boolean, records: ReviewRecords): BoardPair {
  const { originalId, verdict, memo } = records[key] ?? {}
  const guess = guessRoles(first.file, second.file)
  const isChosen = originalId === first.id || originalId === second.id
  const isFirstOriginal = isChosen ? originalId === first.id : guess.originalIndex === 0
  return {
    key,
    original: isFirstOriginal ? first : second,
    edited: isFirstOriginal ? second : first,
    roles: isChosen ? 'chosen' : guess.evidence,
    needsCheck,
    verdict: verdict ?? null,
    memo: memo ?? '',
  }
}
