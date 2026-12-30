import { describe, expect, it } from 'vitest'
import { createRecordStore, isPinned, mergeRecords, parseRecords, RECORDS_KEY, type ReviewRecords } from './records.ts'

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial))
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  }
}

describe('검수 기록', () => {
  it('저장한 내용을 그대로 다시 읽는다', () => {
    const storage = fakeStorage()
    const store = createRecordStore(() => storage)
    const records: ReviewRecords = { 'a|b': { verdict: 'redo', memo: '목 주름', originalId: 'b', link: 'joined' } }

    store.save(records)

    expect(store.load()).toEqual(records)
  })

  it('빈 기록을 저장하면 저장된 자리까지 지운다', () => {
    const storage = fakeStorage({ [RECORDS_KEY]: '{"a|b":{"verdict":"pass"}}' })

    createRecordStore(() => storage).save({})

    expect(storage).toHaveLength(0)
  })

  it('저장소를 쓸 수 없으면 실패를 알린다', () => {
    const store = createRecordStore(() => {
      throw new DOMException('denied', 'SecurityError')
    })

    expect(store.save({ 'a|b': { verdict: 'pass' } })).toBe(false)
    expect(store.load()).toEqual({})
  })

  it.each([null, '', '깨진 글', '[]', '3', '{"a":{"verdict":"pass"}}', '{"a|b":{"verdict":"other"}}'])('읽을 수 없는 값 %j 는 버린다', (stored) => {
    expect(parseRecords(stored)).toEqual({})
  })

  it('내용이 모두 비면 기록을 없앤다', () => {
    const records = mergeRecords({ 'a|b': { verdict: 'pass', memo: '가' } }, { 'a|b': { verdict: undefined, memo: '' } })

    expect(records).toEqual({})
  })

  it.each([
    [{ verdict: 'pass' }, true],
    [{ link: 'joined' }, true],
    [{ memo: '메모만' }, false],
    [{ originalId: 'a' }, false],
    [{ link: 'split', verdict: 'pass' }, false],
  ] as const)('%j 의 짝 고정 여부는 %s 다', (record, expected) => {
    expect(isPinned(record)).toBe(expected)
  })
})
