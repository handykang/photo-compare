import type { BoardPair } from './board.ts'

export function redoRequestText(pairs: readonly BoardPair[]): string {
  const lines = pairs
    .filter(({ verdict }) => verdict === 'redo')
    .map(({ edited, memo }, i) => `${i + 1}. ${edited.file.name}${memo.trim() ? ` - ${memo.trim()}` : ''}`)
  return [`재수정 요청 ${lines.length}장`, '', ...lines].join('\n')
}
