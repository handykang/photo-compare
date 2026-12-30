import { describe, expect, it } from 'vitest'
import { guessRoles } from './roles.ts'

const HOUR = 3_600_000
const file = (name: string, lastModified = 0) => ({ name, lastModified })

describe('guessRoles', () => {
  it.each([
    ['a-0.jpg', 'a-1.jpg'],
    ['a.jpg', 'a-1.jpg'],
    ['a.jpg', 'a (1).jpg'],
    ['a.jpg', 'a_보정.jpg'],
    ['a.jpg', 'b-수정본.jpg'],
    ['a.jpg', 'a_edit.jpg'],
    ['a-원본.jpg', 'a.jpg'],
  ])('이름만으로 %s 를 원본, %s 를 수정본으로 본다', (original, edited) => {
    expect(guessRoles(file(original), file(edited))).toEqual({ originalIndex: 0, evidence: 'clear' })
    expect(guessRoles(file(edited), file(original))).toEqual({ originalIndex: 1, evidence: 'clear' })
  })

  it('이름에 단서가 없으면 늦게 저장된 쪽을 수정본으로 본다', () => {
    expect(guessRoles(file('x.jpg', HOUR), file('y.jpg'))).toEqual({ originalIndex: 1, evidence: 'clear' })
  })

  it.each([0, 1000, 59_999])('저장 시각 차이가 %i ms 뿐이면 근거가 약하다고 표시한다', (elapsed) => {
    expect(guessRoles(file('x.jpg'), file('y.jpg', elapsed)).evidence).toBe('weak')
  })

  it('이름과 시각이 서로 다르게 가리키면 이름을 따르고 어긋남을 표시한다', () => {
    expect(guessRoles(file('a.jpg', HOUR), file('a-보정.jpg'))).toEqual({ originalIndex: 0, evidence: 'conflict' })
  })

  it('서로 다른 번호의 연속 촬영 이름은 단서로 쓰지 않는다', () => {
    expect(guessRoles(file('IMG_1201.jpg'), file('IMG_1202.jpg')).evidence).toBe('weak')
  })
})
