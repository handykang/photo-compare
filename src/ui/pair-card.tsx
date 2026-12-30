import { ArrowLeftRight, Check, Unlink } from 'lucide-react'
import { Button } from '@/components/motion/button/base'
import { Tooltip } from '@/components/motion/tooltip'
import type { Photo } from '../photos/photo.ts'
import type { BoardPair } from '../review/board.ts'
import { Badge, VerdictBadge } from './badge.tsx'
import { IconButton } from './icon-button.tsx'

const ROLE_REASONS = {
  weak: '이름과 저장 시각만으로 원본을 정하기 어려움',
  conflict: '이름과 저장 시각이 서로 다르게 가리킴',
} as const

export interface PairActions {
  readonly onOpen: (key: string) => void
  readonly onSwap: (pair: BoardPair) => void
  readonly onSplit: (pair: BoardPair) => void
  readonly onConfirm: (pair: BoardPair) => void
}

interface PairCardProps extends PairActions {
  readonly pair: BoardPair
}

export function PairCard({ pair, onOpen, onSwap, onSplit, onConfirm }: PairCardProps) {
  const { key, original, edited, roles, needsCheck, verdict, memo } = pair
  return (
    <li className="overflow-hidden rounded-2xl border border-border bg-card" data-pair={key} data-original={original.id} data-check={needsCheck}>
      <button type="button" className="grid w-full grid-cols-2 gap-px outline-offset-[-2px]" aria-label={`${edited.file.name} 비교 열기`} onClick={() => onOpen(key)}>
        <Thumbnail photo={original} caption="원본" />
        <Thumbnail photo={edited} caption="수정본" />
      </button>
      <div className="flex items-center gap-1 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm" title={edited.file.name}>
            {edited.file.name}
          </p>
          {memo && <p className="truncate text-xs text-muted-foreground">{memo}</p>}
        </div>
        {(roles === 'weak' || roles === 'conflict') && (
          <Tooltip content={ROLE_REASONS[roles]}>
            <button type="button" className="rounded-full" aria-label={`원본 확인: ${ROLE_REASONS[roles]}`}>
              <Badge tone="check">원본 확인</Badge>
            </button>
          </Tooltip>
        )}
        <VerdictBadge verdict={verdict} />
        <IconButton label="원본↔수정본 바꾸기" icon={<ArrowLeftRight className="size-4" />} onClick={() => onSwap(pair)} />
        <IconButton label="짝 풀기" icon={<Unlink className="size-4" />} onClick={() => onSplit(pair)} />
      </div>
      {needsCheck && (
        <div className="flex items-center justify-between border-t border-border py-2 pr-2 pl-4">
          <Badge tone="check">확인 필요</Badge>
          <Button size="sm" variant="outline" className="h-9" onClick={() => onConfirm(pair)}>
            <Check className="size-3.5" aria-hidden />
            짝이 맞음
          </Button>
        </div>
      )}
    </li>
  )
}

export function Thumbnail({ photo, caption }: { readonly photo: Photo; readonly caption?: string }) {
  return (
    <span className="relative block aspect-[4/3] bg-stage">
      <img src={photo.thumbnailUrl} alt="" loading="lazy" decoding="async" draggable={false} className="absolute inset-0 size-full object-contain" />
      {caption && <PhotoCaption>{caption}</PhotoCaption>}
    </span>
  )
}

export function PhotoCaption({ children }: { readonly children: string }) {
  return <span className="absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white">{children}</span>
}
