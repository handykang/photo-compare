export type RoleEvidence = 'clear' | 'weak' | 'conflict'

export interface RoleGuess {
  readonly originalIndex: 0 | 1
  readonly evidence: RoleEvidence
}

type FileFacts = Pick<File, 'name' | 'lastModified'>

const EDITED_WORDS = /수정|보정|편집|리터치|완성|최종|edit|retouch|final|after/i
const ORIGINAL_WORDS = /원본|촬영본|original|origin|raw|before/i
const TRAILING_NUMBER = /^(.*?)[-_ ]\(?(\d{1,2})\)?$/
const SEPARATE_SAVE_MS = 60_000

export function guessRoles(first: FileFacts, second: FileFacts): RoleGuess {
  const byName = originalByName(first.name, second.name)
  const elapsed = second.lastModified - first.lastModified
  const byTime = elapsed === 0 ? null : elapsed > 0 ? 0 : 1
  const isTimeClear = Math.abs(elapsed) >= SEPARATE_SAVE_MS
  if (byName !== null) {
    const isContradicted = isTimeClear && byTime !== byName
    return { originalIndex: byName, evidence: isContradicted ? 'conflict' : 'clear' }
  }
  return { originalIndex: byTime ?? 0, evidence: isTimeClear ? 'clear' : 'weak' }
}

function originalByName(first: string, second: string): 0 | 1 | null {
  const a = first.replace(/\.[^.]+$/, '')
  const b = second.replace(/\.[^.]+$/, '')
  const lean = wordLean(b) - wordLean(a)
  if (lean !== 0) return lean > 0 ? 0 : 1
  return numberLean(a, b)
}

function wordLean(stem: string): number {
  return Number(EDITED_WORDS.test(stem)) - Number(ORIGINAL_WORDS.test(stem))
}

function numberLean(a: string, b: string): 0 | 1 | null {
  if (a.startsWith(b) && TRAILING_NUMBER.exec(a)?.[1] === b) return 1
  if (b.startsWith(a) && TRAILING_NUMBER.exec(b)?.[1] === a) return 0
  const [, stemA, numberA] = TRAILING_NUMBER.exec(a) ?? []
  const [, stemB, numberB] = TRAILING_NUMBER.exec(b) ?? []
  if (stemA === undefined || stemA !== stemB || numberA === numberB) return null
  return Number(numberA) < Number(numberB) ? 0 : 1
}
