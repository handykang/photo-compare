import { describe, expect, it } from 'vitest'
import type { Photo } from '../photos/photo.ts'
import { buildBoard, joinPhotos, swapRoles, type Board } from './board.ts'
import { redoRequestText } from './redo-request.ts'

const photo = (id: string, name = `${id}.jpg`): Photo => ({ id, file: new File([], name, { lastModified: 0 }), width: 3, height: 2, thumbnailUrl: '' })
const photos = [photo('a', '1.jpg'), photo('b', '1-보정.jpg'), photo('c', '2.jpg'), photo('d', '2-보정.jpg')]
const proposed = [
  { key: 'a|b', isConfident: true },
  { key: 'c|d', isConfident: false },
]
const summary = ({ pairs, unmatched }: Board) => ({
  pairs: pairs.map(({ original, edited, needsCheck }) => `${original.id}>${edited.id}${needsCheck ? '?' : ''}`),
  unmatched: unmatched.map(({ id }) => id),
})

describe('buildBoard', () => {
  it('확신하는 짝과 확인할 짝을 나눈다', () => {
    expect(summary(buildBoard(photos, proposed, {}))).toEqual({ pairs: ['a>b', 'c>d?'], unmatched: [] })
  })

  it('푼 짝의 두 장은 짝 없음이 된다', () => {
    expect(summary(buildBoard(photos, proposed, { 'c|d': { link: 'split' } }))).toEqual({ pairs: ['a>b'], unmatched: ['d', 'c'] })
  })

  it('검수한 짝은 나중에 다른 짝이 제안돼도 유지된다', () => {
    const board = buildBoard(photos, [{ key: 'a|c', isConfident: true }], { 'a|b': { verdict: 'redo' } })

    expect(summary(board)).toEqual({ pairs: ['a>b'], unmatched: ['d', 'c'] })
  })

  it('넣지 않은 사진의 기록은 무시한다', () => {
    expect(summary(buildBoard(photos.slice(0, 2), proposed.slice(0, 1), { 'c|d': { verdict: 'pass' } }))).toEqual({ pairs: ['a>b'], unmatched: [] })
  })
})

describe('메모만 남긴 짝', () => {
  const records = { 'a|b': { memo: '손끝' } } as const

  it('자동 제안이 바뀌어도 화면에 남고 확인 필요로 둔다', () => {
    expect(summary(buildBoard(photos, [{ key: 'a|c', isConfident: true }], records)).pairs).toEqual(['a>b?'])
  })

  it('확신하는 제안과 같으면 확인 필요로 바꾸지 않는다', () => {
    expect(summary(buildBoard(photos, proposed, records)).pairs).toEqual(['a>b', 'c>d?'])
  })
})

describe('joinPhotos', () => {
  it('지금 넣지 않은 사진과의 옛 검수가 새로 이은 짝을 덮지 않는다', () => {
    const records = { 'a|b': { verdict: 'pass' } } as const
    const withoutB = photos.filter(({ id }) => id !== 'b')

    const joined = joinPhotos(buildBoard(withoutB, [], records), records, 'a', 'c')

    expect(summary(buildBoard(photos, proposed, joined)).pairs).toEqual(['a>c'])
  })

  it('검수한 짝에서 한 장을 떼어 다른 사진과 이으면 남은 장은 짝 없음이 된다', () => {
    const records = { 'a|b': { verdict: 'pass' } } as const

    const joined = joinPhotos(buildBoard(photos, proposed, records), records, 'a', 'c')

    expect(summary(buildBoard(photos, proposed, joined))).toEqual({ pairs: ['a>c'], unmatched: ['b', 'd'] })
  })

  it('풀었던 두 장을 다시 이을 수 있다', () => {
    const records = { 'c|d': { link: 'split' } } as const

    const joined = joinPhotos(buildBoard(photos, proposed, records), records, 'd', 'c')

    expect(summary(buildBoard(photos, proposed, joined)).pairs).toEqual(['a>b', 'c>d'])
  })
})

describe('swapRoles', () => {
  it('전체를 바꿔도 확인할 짝은 확인 필요로 남고, 두 번 바꾸면 처음과 같다', () => {
    const once = swapRoles({}, buildBoard(photos, proposed, {}).pairs)
    const swapped = buildBoard(photos, proposed, once)
    const twice = buildBoard(photos, proposed, swapRoles(once, swapped.pairs))

    expect(summary(swapped).pairs).toEqual(['b>a', 'd>c?'])
    expect(summary(twice).pairs).toEqual(['a>b', 'c>d?'])
  })
})

describe('redoRequestText', () => {
  it('재수정할 수정본의 개수, 이름, 메모만 적는다', () => {
    const { pairs } = buildBoard(photos, proposed, { 'a|b': { verdict: 'redo', memo: ' 피부 톤 ' }, 'c|d': { verdict: 'redo' } })

    expect(redoRequestText(pairs)).toBe('재수정 요청 2장\n\n1. 1-보정.jpg - 피부 톤\n2. 2-보정.jpg')
  })
})
