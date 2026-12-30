import { describe, expect, it } from 'vitest'
import { readEntry, withoutSystemFiles } from './collect-files.ts'
import { reasonForFailure } from './image-format.ts'

const fileEntry = (name: string) => ({ isFile: true, name, file: (done: (file: File) => void) => done(new File([], name)) }) as unknown as FileSystemEntry

function folderEntry(children: FileSystemEntry[], batchSize: number): FileSystemEntry {
  const createReader = () => {
    const rest = [...children]
    return { readEntries: (done: (entries: FileSystemEntry[]) => void) => done(rest.splice(0, batchSize)) }
  }
  return { isFile: false, createReader } as unknown as FileSystemEntry
}

describe('파일 모으기', () => {
  it('브라우저가 나눠 주는 큰 폴더와 하위 폴더를 끝까지 읽는다', async () => {
    const many = Array.from({ length: 230 }, (_, i) => fileEntry(`${i}.jpg`))

    const files = await readEntry(folderEntry([...many, folderEntry([fileEntry('안쪽.jpg')], 1)], 100))

    expect(files).toHaveLength(231)
    expect(files.at(-1)?.name).toBe('안쪽.jpg')
  })

  it('읽지 못한 파일이 있어도 나머지를 읽고, 못 읽은 이름은 빈 파일로 남긴다', async () => {
    const locked = { isFile: true, name: '잠김.jpg', file: (_: unknown, fail: (error: Error) => void) => fail(new Error('denied')) } as unknown as FileSystemEntry

    const files = await readEntry(folderEntry([locked, fileEntry('a.jpg')], 100))

    expect(files.map(({ name, size }) => [name, size])).toEqual([['잠김.jpg', 0], ['a.jpg', 0]])
  })

  it('운영체제가 만든 숨은 파일은 뺀다', () => {
    const files = ['.DS_Store', '._a.jpg', 'Thumbs.db', 'a.jpg'].map((name) => new File([], name))

    expect(withoutSystemFiles(files).map(({ name }) => name)).toEqual(['a.jpg'])
  })
})

describe('reasonForFailure', () => {
  it.each([
    ['a.HEIC', '', 'unsupported'],
    ['a.cr3', '', 'unsupported'],
    ['notes.txt', 'text/plain', 'unsupported'],
    ['a.jpg', 'image/jpeg', 'unreadable'],
    ['a.heic', 'image/heic', 'unsupported'],
  ] as const)('%s 는 %s %s', (name, type, reason) => {
    expect(reasonForFailure({ name, type })).toBe(reason)
  })
})
