export type Verdict = 'pass' | 'redo'

export interface ReviewRecord {
  readonly link?: 'joined' | 'split'
  readonly verdict?: Verdict
  readonly memo?: string
  readonly originalId?: string
}

export type ReviewRecords = Readonly<Record<string, ReviewRecord>>

export const RECORDS_KEY = 'photo-compare:records:v1'

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

export function photoIdsOf(key: string): [string, string] {
  return key.split('|') as [string, string]
}

export function isPinned({ link, verdict }: ReviewRecord): boolean {
  return link !== 'split' && (link === 'joined' || verdict !== undefined)
}

export function mergeRecords(records: ReviewRecords, changes: Readonly<Record<string, Partial<ReviewRecord>>>): ReviewRecords {
  const next: Record<string, ReviewRecord> = { ...records }
  for (const [key, change] of Object.entries(changes)) {
    const merged = withoutEmpty({ ...next[key], ...change })
    if (Object.keys(merged).length > 0) next[key] = merged
    else delete next[key]
  }
  return next
}

export function parseRecords(stored: string | null): ReviewRecords {
  if (!stored) return {}
  try {
    const parsed: unknown = JSON.parse(stored)
    if (!isObject(parsed)) return {}
    const entries = Object.entries(parsed).flatMap(([key, value]) => {
      const record = isObject(value) && key.split('|').length === 2 ? toRecord(value) : {}
      return Object.keys(record).length > 0 ? [[key, record] as const] : []
    })
    return Object.fromEntries(entries)
  } catch {
    return {}
  }
}

export interface RecordStore {
  load(): ReviewRecords
  save(records: ReviewRecords): boolean
}

export function createRecordStore(storage: () => Storage): RecordStore {
  return {
    load() {
      try {
        return parseRecords(storage().getItem(RECORDS_KEY))
      } catch {
        return {}
      }
    },
    save(records) {
      try {
        if (Object.keys(records).length === 0) storage().removeItem(RECORDS_KEY)
        else storage().setItem(RECORDS_KEY, JSON.stringify(records))
        return true
      } catch {
        return false
      }
    },
  }
}

function toRecord({ link, verdict, memo, originalId }: Record<string, unknown>): ReviewRecord {
  return withoutEmpty({
    link: link === 'joined' || link === 'split' ? link : undefined,
    verdict: verdict === 'pass' || verdict === 'redo' ? verdict : undefined,
    memo: typeof memo === 'string' ? memo : undefined,
    originalId: typeof originalId === 'string' ? originalId : undefined,
  })
}

function withoutEmpty(record: Partial<ReviewRecord>): ReviewRecord {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== ''))
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
