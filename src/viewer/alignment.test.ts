import { describe, expect, it } from 'vitest'
import { areaOfBoth, editedToOriginal, IDENTITY, invert, mapPoint, multiply } from './alignment.ts'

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

  it('조금 비껴 놓은 정렬은 그대로 쓴다', () => {
    const edited = { id: 'e', width: 6000, height: 4000 }

    expect(editedToOriginal(compared('e', 'o', { a: 1, b: 0, tx: 96, ty: 0 }), original, edited)).toEqual([1, 0, -0, 1, 1500, 0])
  })

  it('두 사진이 거의 겹치지 않는 정렬은 버리고 가운데에 맞춘다', () => {
    const edited = { id: 'e', width: 6000, height: 4000 }

    expect(editedToOriginal(compared('e', 'o', { a: 1, b: 0, tx: 330, ty: 0 }), original, edited)).toEqual([1, 0, 0, 1, 0, 0])
  })

  it('많이 잘라 낸 원본은 수정본이 훨씬 커도 정렬을 지킨다', () => {
    const edited = { id: 'e', width: 6000, height: 4000 }
    const [scale] = editedToOriginal(compared('e', 'o', { a: 2.4, b: 0, tx: -260, ty: -150 }), original, edited)

    expect(scale).toBeCloseTo(2.4)
  })

  it('역행렬을 곱하면 제자리로 온다', () => {
    const matrix = [1.1, 0.2, -0.2, 1.1, 30, -12] as const

    multiply(matrix, invert(matrix)).forEach((value, i) => expect(value).toBeCloseTo(IDENTITY[i]!))
  })
})

describe('areaOfBoth', () => {
  it('원본 안에 든 수정본은 영역을 넓히지 않는다', () => {
    expect(areaOfBoth(original, { width: 3000, height: 2000 }, [1, 0, 0, 1, 500, 400])).toEqual({ x: 0, y: 0, width: 6000, height: 4000 })
  })

  it('밖으로 나간 수정본의 모서리까지 감싼다', () => {
    expect(areaOfBoth(original, original, [1, 0, 0, 1, -100, 50])).toEqual({ x: -100, y: 0, width: 6100, height: 4050 })
  })

  it('기울어진 수정본은 네 모서리를 모두 감싼다', () => {
    expect(areaOfBoth(original, { width: 4000, height: 6000 }, [0, 1, -1, 0, 6100, -20])).toEqual({ x: 0, y: -20, width: 6100, height: 4020 })
  })
})
