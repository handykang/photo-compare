import { Link2, X } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/motion/button/base'
import { cn } from '@/lib/utils'
import type { Photo } from '../photos/photo.ts'
import type { Board } from '../review/board.ts'
import { IconButton } from './icon-button.tsx'
import { PairCard, Thumbnail, type PairActions } from './pair-card.tsx'

interface CheckPanelProps extends PairActions {
  readonly board: Board
  readonly onJoin: (a: string, b: string) => void
}

export function CheckPanel({ board, onJoin, ...actions }: CheckPanelProps) {
  const [picked, setPicked] = useState<readonly string[]>([])
  const doubtful = board.pairs.filter(({ needsCheck }) => needsCheck)
  const selectable = [...doubtful.flatMap(({ original, edited }) => [original, edited]), ...board.unmatched]
  const chosen = picked.flatMap((id) => selectable.find((photo) => photo.id === id) ?? [])
  const togglePick = ({ id }: Photo) => {
    const kept = chosen.map((photo) => photo.id)
    setPicked(kept.includes(id) ? kept.filter((other) => other !== id) : [...kept.slice(-1), id])
  }
  const join = () => {
    onJoin(chosen[0]!.id, chosen[1]!.id)
    setPicked([])
  }
  return (
    <div className="space-y-10 pb-24">
      {doubtful.length > 0 && (
        <section aria-labelledby="doubtful-title" className="space-y-4">
          <SectionTitle id="doubtful-title" title="확인 필요" count={doubtful.length} />
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {doubtful.map((pair) => (
              <PairCard key={pair.key} pair={pair} {...actions} />
            ))}
          </ul>
        </section>
      )}
      {selectable.length > 0 && (
        <section aria-labelledby="pick-title" className="space-y-4">
          <SectionTitle id="pick-title" title="두 장 골라 잇기" count={selectable.length} />
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            {selectable.map((photo) => (
              <PickTile key={photo.id} photo={photo} isUnmatched={board.unmatched.includes(photo)} isPicked={chosen.includes(photo)} onPick={() => togglePick(photo)} />
            ))}
          </ul>
        </section>
      )}
      {chosen.length > 0 && (
        <div role="toolbar" aria-label="고른 사진" className="fixed inset-x-0 bottom-5 z-30 mx-auto flex w-fit items-center gap-2 rounded-full border border-border-strong bg-background p-2 pl-4 shadow-lg">
          <span className="text-sm tabular-nums">{chosen.length}/2</span>
          <Button disabled={chosen.length < 2} onClick={join}>
            <Link2 className="size-4" aria-hidden />
            잇기
          </Button>
          <IconButton label="고르기 취소" icon={<X className="size-4" />} onClick={() => setPicked([])} />
        </div>
      )}
    </div>
  )
}

function SectionTitle({ id, title, count }: { readonly id: string; readonly title: string; readonly count: number }) {
  return (
    <h2 id={id} className="text-sm font-medium">
      {title} <span className="text-muted-foreground tabular-nums">{count}</span>
    </h2>
  )
}

interface PickTileProps {
  readonly photo: Photo
  readonly isUnmatched: boolean
  readonly isPicked: boolean
  readonly onPick: () => void
}

function PickTile({ photo, isUnmatched, isPicked, onPick }: PickTileProps) {
  return (
    <li>
      <button type="button" aria-pressed={isPicked} className={cn('w-full overflow-hidden rounded-xl border border-border bg-card text-left', isPicked && 'ring-2 ring-foreground')} onClick={onPick}>
        <Thumbnail photo={photo} caption={isUnmatched ? '짝 없음' : '확인 필요'} />
        <span className="block truncate px-3 py-2 text-xs" title={photo.file.name}>
          {photo.file.name}
        </span>
      </button>
    </li>
  )
}
