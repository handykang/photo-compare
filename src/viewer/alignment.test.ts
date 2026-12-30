import { describe, expect, it } from 'vitest'
import { editedToOriginal, IDENTITY, invert, mapPoint, multiply } from './alignment.ts'

const original = { id: 'o', width: 6000, height: 4000 }
const compared = (a: string, b: string, transform = { a: 1, b: 0, tx: 0, ty: 0 }, score = 0.9) => ({ a, b, score, detail: 0.5, transform })

describe('editedToOriginal', () => {
  it('절반 크기로 저장한 수정본은 두 배로 그려 같은 자리에 놓는다', () => {
    const edited = { id: 'e', width: 3000, height: 2000 }

    expect(mapPoint(editedToOriginal(compared('o', 'e'), original, edited), 1500, 500)).toEqual([3000, 1000])
  })

  it('비교한 순서가 반대여도 같은 자리다', () => {
    const edited = { id: 'e', width: 4800, height: 3200 }
    const crop = { a: 1.25, b: 0, tx: -48, ty: -32 }
    const reverse = { a: 0.8, b: 0, tx: 38.4, ty: 25.6 }

    const forward = mapPoint(editedToOriginal(compared('o', 'e', crop), original, edited), 1000, 700)
    const backward = mapPoint(editedToOriginal(compared('e', 'o', reverse), original, edited), 1000, 700)

    expect(backward[0]).toBeCloseTo(forward[0], 6)
    expect(backward[1]).toBeCloseTo(forward[1], 6)
  })

  it.each([null, compared('o', 'e', { a: 2, b: 1, tx: 9, ty: 9 }, 0.1)])('믿을 만한 비교가 없으면 가운데에 맞춘다', (comparison) => {
    const edited = { id: 'e', width: 2000, height: 2000 }

    expect(editedToOriginal(comparison, original, edited)).toEqual([2, 0, 0, 2, 1000, 0])
  })

  it('역행렬을 곱하면 제자리로 온다', () => {
    const matrix = [1.1, 0.2, -0.2, 1.1, 30, -12] as const

    multiply(matrix, invert(matrix)).forEach((value, i) => expect(value).toBeCloseTo(IDENTITY[i]!))
  })
})
