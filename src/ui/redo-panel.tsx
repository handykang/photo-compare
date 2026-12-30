import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/motion/button/base'
import { Input } from '@/components/motion/input'
import type { BoardPair } from '../review/board.ts'
import { redoRequestText } from '../review/redo-request.ts'
import { Thumbnail } from './pair-card.tsx'

const COPIED_MS = 2000

interface RedoPanelProps {
  readonly pairs: readonly BoardPair[]
  readonly onOpen: (key: string) => void
  readonly onMemo: (pair: BoardPair, memo: string) => void
}

export function RedoPanel({ pairs, onOpen, onMemo }: RedoPanelProps) {
  if (pairs.length === 0) return <p className="py-20 text-center text-sm text-muted-foreground">재수정할 사진 없음</p>
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium">
          재수정 필요 <span className="text-muted-foreground tabular-nums">{pairs.length}</span>
        </h2>
        <CopyButton text={redoRequestText(pairs)} />
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {pairs.map((pair) => (
          <li key={pair.key} className="flex items-center gap-4 p-3">
            <button type="button" className="w-24 shrink-0 overflow-hidden rounded-lg md:w-32" aria-label={`${pair.edited.file.name} 비교 열기`} onClick={() => onOpen(pair.key)}>
              <Thumbnail photo={pair.edited} />
            </button>
            <div className="min-w-0 flex-1 space-y-2">
              <p className="truncate text-sm" title={pair.edited.file.name}>
                {pair.edited.file.name}
              </p>
              <Input value={pair.memo} placeholder="메모" aria-label={`${pair.edited.file.name} 메모`} onChange={(memo) => onMemo(pair, memo)} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

type CopyResult = 'copied' | 'failed'

function CopyButton({ text }: { readonly text: string }) {
  const [result, setResult] = useState<CopyResult | null>(null)
  useEffect(() => {
    if (!result) return
    const timer = setTimeout(() => setResult(null), COPIED_MS)
    return () => clearTimeout(timer)
  }, [result])
  const copy = () => navigator.clipboard.writeText(text).then(() => setResult('copied'), () => setResult('failed'))
  return (
    <Button onClick={copy}>
      {result === 'copied' ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{labelOf(result)}</span>
    </Button>
  )
}

function labelOf(result: CopyResult | null): string {
  if (result === 'copied') return '복사됨'
  return result === 'failed' ? '복사하지 못함' : '목록 복사'
}
