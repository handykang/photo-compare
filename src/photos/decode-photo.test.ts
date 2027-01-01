import { describe, expect, it } from 'vitest'
import { reducedSize } from './decode-photo.ts'
import { jpegSizeOf } from './jpeg-size.ts'

const segment = (marker: number, body: number[]) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body]
const frame = (marker: number, width: number, height: number) => segment(marker, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 3])
const jpeg = (...parts: number[][]) => Uint8Array.from([0xff, 0xd8, ...parts.flat()]).buffer

describe('jpegSizeOf', () => {
  it.each([
    ['기본', jpeg(segment(0xe0, [1, 2, 3]), frame(0xc0, 5800, 3869))],
    ['프로그레시브', jpeg(segment(0xe1, [0xff, 0xc0, 0, 0]), segment(0xc4, [0]), frame(0xc2, 5800, 3869))],
    ['마커 앞 채움', jpeg([0xff, 0xff], frame(0xc0, 5800, 3869))],
  ])('%s 사진의 크기를 읽는다', (_, bytes) => {
    expect(jpegSizeOf(bytes)).toEqual({ width: 5800, height: 3869 })
  })

  it.each([
    ['빈 파일', new ArrayBuffer(0)],
    ['JPEG가 아닌 파일', Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]).buffer],
    ['크기 앞에서 끊긴 파일', jpeg(segment(0xe0, [1, 2, 3]), [0xff, 0xc0, 0])],
    ['크기 없이 사진이 시작된 파일', jpeg(segment(0xda, [0, 0, 0, 0, 0, 0, 0, 0]))],
    ['마커가 깨진 파일', jpeg([1, 2, 3, 4, 5, 6, 7, 8, 9])],
  ])('%s은 크기를 모른다고 한다', (_, bytes) => {
    expect(jpegSizeOf(bytes)).toBeNull()
  })
})

describe('reducedSize', () => {
  it.each([
    [{ width: 5800, height: 3869 }, { width: 1450, height: 968 }],
    [{ width: 3869, height: 5800 }, { width: 968, height: 1450 }],
    [{ width: 1500, height: 1000 }, { width: 1313, height: 875 }],
    [{ width: 1152, height: 800 }, null],
    [{ width: 300, height: 200 }, null],
  ])('%o 는 %o 로 줄여 읽어도 긴 변이 1152를 넘는다', (stored, reduced) => {
    expect(reducedSize(stored, 1152)).toEqual(reduced)
  })
})
