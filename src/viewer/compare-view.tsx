import { ArrowLeftRight, Check, ChevronLeft, ChevronRight, Columns2, Minus, Plus, RotateCcw, SquareSplitHorizontal, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '@/components/motion/button/base'
import { Input } from '@/components/motion/input'
import { cn } from '@/lib/utils'
import type { ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import type { BoardPair } from '../review/board.ts'
import type { Verdict } from '../review/records.ts'
import { Badge } from '../ui/badge.tsx'
import { IconButton } from '../ui/icon-button.tsx'
import { PhotoStage } from './photo-stage.tsx'
import type { StageController, StageLayout } from './stage-controller.ts'

const ZOOM_STEP = 1.5
const PAN_STEP = 80

interface CompareViewProps {
  readonly pairs: readonly BoardPair[]
  readonly listedKeys: readonly string[]
  readonly startKey: string
  readonly layout: StageLayout
  readonly onLayout: (layout: StageLayout) => void
  readonly comparePair: (pair: PhotoPair) => Promise<ComparedPair>
  readonly onVerdict: (pair: BoardPair, verdict: Verdict | undefined) => void
  readonly onMemo: (pair: BoardPair, memo: string) => void
  readonly onSwap: (pair: BoardPair) => void
  readonly onClose: () => void
}

export function CompareView({ pairs, listedKeys, startKey, layout, onLayout, comparePair, onVerdict, onMemo, onSwap, onClose }: CompareViewProps) {
  const [firstListed] = useState(listedKeys)
  const order = [...new Set([...firstListed, ...listedKeys])]
  const [key, setKey] = useState(startKey)
  const [percent, setPercent] = useState(0)
  const dialog = useRef<HTMLDivElement>(null)
  const stage = useRef<StageController>(null)
  const position = order.indexOf(key)
  const pair = pairs.find((candidate) => candidate.key === key)
  const neighbours = [position + 1, position - 1].flatMap((i) => {
    const neighbour = pairs.find((candidate) => candidate.key === order[i])
    return neighbour ? [neighbour.original, neighbour.edited] : []
  })
  const step = (offset: number) => setKey(order[position + offset] ?? key)
  const toggleLayout = () => onLayout(layout === 'side' ? 'split' : 'side')
  const holdStage = useCallback((controller: StageController | null) => {
    stage.current = controller
  }, [])
  const showZoom = useCallback((next: number) => setPercent(next), [])

  const isGone = !pair
  const leave = useEffectEvent(onClose)

  useEffect(() => dialog.current?.focus(), [])

  useEffect(() => {
    if (isGone) leave()
  }, [isGone])

  const pressKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      onClose()
      return
    }
    if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
    const actions: Record<string, () => void> = {
      ArrowLeft: () => (event.shiftKey ? stage.current?.pan(PAN_STEP, 0) : step(-1)),
      ArrowRight: () => (event.shiftKey ? stage.current?.pan(-PAN_STEP, 0) : step(1)),
      ArrowUp: () => stage.current?.pan(0, PAN_STEP),
      ArrowDown: () => stage.current?.pan(0, -PAN_STEP),
      KeyV: toggleLayout,
      Digit0: () => stage.current?.fit(),
      Digit1: () => stage.current?.showActualPixels(),
      Equal: () => stage.current?.zoomBy(ZOOM_STEP),
      Minus: () => stage.current?.zoomBy(1 / ZOOM_STEP),
    }
    const action = actions[event.code]
    if (!action) return
    event.preventDefault()
    action()
  })

  useEffect(() => {
    const listen = (event: KeyboardEvent) => pressKey(event)
    window.addEventListener('keydown', listen)
    return () => window.removeEventListener('keydown', listen)
  }, [])

  if (!pair) return null
  return (
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={`${pair.edited.file.name} 비교`} tabIndex={-1} className="fixed inset-0 z-40 flex flex-col bg-background outline-none">
      <header className="flex items-center gap-1 px-2 py-2 md:px-4">
        <IconButton label="닫기" shortcut="Esc" icon={<X className="size-5" />} onClick={onClose} />
        <PairStepper position={position} total={order.length} onStep={step} />
        <p className="hidden min-w-0 flex-1 truncate px-3 text-sm md:block" title={`${pair.original.file.name} → ${pair.edited.file.name}`}>
          <span className="text-muted-foreground">{pair.original.file.name} →</span> {pair.edited.file.name}
        </p>
        {pair.needsCheck && (
          <span className="hidden md:block">
            <Badge tone="check">확인 필요</Badge>
          </span>
        )}
        <span className="flex-1 md:hidden" />
        <IconButton label="원본↔수정본 바꾸기" icon={<ArrowLeftRight className="size-4" />} onClick={() => onSwap(pair)} />
        <LayoutButton layout={layout} onToggle={toggleLayout} />
      </header>
      <PhotoStage original={pair.original} edited={pair.edited} neighbours={neighbours} layout={layout} comparePair={comparePair} onZoom={showZoom} onController={holdStage} />
      <footer className="flex flex-col gap-2 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:flex-row md:items-center md:px-4">
        <ZoomControls percent={percent} stage={stage} />
        <VerdictButtons verdict={pair.verdict} onVerdict={(verdict) => onVerdict(pair, verdict)} />
        <Input className="min-w-0 flex-1" value={pair.memo} placeholder="메모" aria-label="메모" onChange={(memo) => onMemo(pair, memo)} />
      </footer>
    </div>
  )
}

interface PairStepperProps {
  readonly position: number
  readonly total: number
  readonly onStep: (offset: number) => void
}

function PairStepper({ position, total, onStep }: PairStepperProps) {
  return (
    <div className="flex items-center">
      <IconButton label="이전 쌍" shortcut="←" icon={<ChevronLeft className="size-5" />} disabled={position === 0} onClick={() => onStep(-1)} />
      <span className="min-w-12 text-center text-sm tabular-nums" aria-live="polite" data-testid="position">
        {position + 1}/{total}
      </span>
      <IconButton label="다음 쌍" shortcut="→" icon={<ChevronRight className="size-5" />} disabled={position === total - 1} onClick={() => onStep(1)} />
    </div>
  )
}

function LayoutButton({ layout, onToggle }: { readonly layout: StageLayout; readonly onToggle: () => void }) {
  const isSplit = layout === 'split'
  return (
    <IconButton
      label={isSplit ? '나란히 보기' : '분할 보기'}
      shortcut="V"
      variant="secondary"
      icon={isSplit ? <Columns2 className="size-4" /> : <SquareSplitHorizontal className="size-4" />}
      onClick={onToggle}
    />
  )
}

function ZoomControls({ percent, stage }: { readonly percent: number; readonly stage: { readonly current: StageController | null } }) {
  return (
    <div className="flex items-center justify-center gap-1">
      <IconButton label="축소" shortcut="-" icon={<Minus className="size-4" />} onClick={() => stage.current?.zoomBy(1 / ZOOM_STEP)} />
      <output className="w-12 text-center text-sm tabular-nums" aria-label="확대 비율" data-testid="zoom">
        {percent}%
      </output>
      <IconButton label="확대" shortcut="+" icon={<Plus className="size-4" />} onClick={() => stage.current?.zoomBy(ZOOM_STEP)} />
      <Button variant="ghost" size="sm" className="h-10 md:h-9" aria-keyshortcuts="0" onClick={() => stage.current?.fit()}>
        맞춤
      </Button>
      <Button variant="ghost" size="sm" className="h-10 md:h-9" aria-keyshortcuts="1" onClick={() => stage.current?.showActualPixels()}>
        100%
      </Button>
    </div>
  )
}

interface VerdictButtonsProps {
  readonly verdict: Verdict | null
  readonly onVerdict: (verdict: Verdict | undefined) => void
}

function VerdictButtons({ verdict, onVerdict }: VerdictButtonsProps) {
  const toggle = (next: Verdict) => onVerdict(verdict === next ? undefined : next)
  return (
    <div role="group" aria-label="검수" className="flex gap-2">
      <Button variant="outline" aria-pressed={verdict === 'pass'} className={cn('h-11 flex-1 whitespace-nowrap', verdict === 'pass' && 'border-pass bg-pass/10 text-pass')} onClick={() => toggle('pass')}>
        <Check className="size-4" aria-hidden />
        통과
      </Button>
      <Button variant="outline" aria-pressed={verdict === 'redo'} className={cn('h-11 flex-1 whitespace-nowrap', verdict === 'redo' && 'border-redo bg-redo/10 text-redo')} onClick={() => toggle('redo')}>
        <RotateCcw className="size-4" aria-hidden />
        재수정 필요
      </Button>
    </div>
  )
}
