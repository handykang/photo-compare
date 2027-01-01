import { ArrowLeftRight, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import type { ComparedPair, PhotoPair } from '../analysis/protocol.ts'
import type { Photo } from '../photos/photo.ts'
import { buildBoard, joinPhotos, swapRoles, type Board, type BoardPair, type ProposedPair } from '../review/board.ts'
import { mergeRecords, type ReviewRecord } from '../review/records.ts'
import { CheckPanel } from '../ui/check-panel.tsx'
import { FileButtons } from '../ui/file-buttons.tsx'
import { IconButton } from '../ui/icon-button.tsx'
import { PairCard, type PairActions } from '../ui/pair-card.tsx'
import { RedoPanel } from '../ui/redo-panel.tsx'
import { CompareView } from '../viewer/compare-view.tsx'
import type { StageLayout } from '../viewer/stage-controller.ts'
import type { OpenPair } from './use-open-pair.ts'
import type { RecordsState } from './use-records.ts'

export { PhotoSession } from './photo-session.ts'

type Section = 'all' | 'check' | 'redo'

interface WorkspaceProps extends OpenPair, Pick<RecordsState, 'records' | 'changeRecords'> {
  readonly photos: readonly Photo[]
  readonly proposed: readonly ProposedPair[]
  readonly comparePair: (pair: PhotoPair) => Promise<ComparedPair>
  readonly onFiles: (files: File[]) => void
  readonly onClear: () => void
}

export function Workspace({ photos, proposed, records, changeRecords, openKey, openPair, closePair, comparePair, onFiles, onClear }: WorkspaceProps) {
  const [section, setSection] = useState<Section>('all')
  const [layout, setLayout] = useState<StageLayout>('side')
  const board = useMemo(() => buildBoard(photos, proposed, records), [photos, proposed, records])
  const shown = pairsIn(section, board)
  const changePair = (pair: BoardPair, change: Partial<ReviewRecord>) => changeRecords((current) => mergeRecords(current, { [pair.key]: change }))
  const setMemo = (pair: BoardPair, memo: string) => changePair(pair, { memo })
  const actions: PairActions = {
    onOpen: openPair,
    onSwap: (pair) => changeRecords((current) => swapRoles(current, [pair])),
    onSplit: (pair) => changePair(pair, { link: 'split' }),
    onConfirm: (pair) => changePair(pair, { link: 'joined' }),
  }
  return (
    <>
      <SectionBar
        board={board}
        section={section}
        onSection={setSection}
        onFiles={onFiles}
        onSwapAll={() => changeRecords((current) => swapRoles(current, board.pairs))}
        onClear={onClear}
      />
      {section === 'all' && <PairGrid board={board} {...actions} onCheck={() => setSection('check')} />}
      {section === 'check' && <CheckPanel board={board} {...actions} onJoin={(a, b) => changeRecords((current) => joinPhotos(board, current, a, b))} />}
      {section === 'redo' && <RedoPanel pairs={shown} onOpen={openPair} onMemo={setMemo} />}
      {openKey !== null && createPortal(
        <CompareView
          pairs={board.pairs}
          listedKeys={(shown.some(({ key }) => key === openKey) ? shown : board.pairs).map(({ key }) => key)}
          startKey={openKey}
          layout={layout}
          onLayout={setLayout}
          comparePair={comparePair}
          onVerdict={(pair, verdict) => changePair(pair, { verdict })}
          onMemo={setMemo}
          onSwap={actions.onSwap}
          onClose={closePair}
        />,
        document.body,
      )}
    </>
  )
}

interface SectionBarProps {
  readonly board: Board
  readonly section: Section
  readonly onSection: (section: Section) => void
  readonly onFiles: (files: File[]) => void
  readonly onSwapAll: () => void
  readonly onClear: () => void
}

function SectionBar({ board, section, onSection, onFiles, onSwapAll, onClear }: SectionBarProps) {
  const toCheck = pairsIn('check', board).length + board.unmatched.length
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <Tabs value={section} onValueChange={onSection}>
        <TabsList aria-label="보기">
          <TabsTrigger value="all">전체 {board.pairs.length}</TabsTrigger>
          <TabsTrigger value="check">짝 확인 {toCheck}</TabsTrigger>
          <TabsTrigger value="redo">재수정 {pairsIn('redo', board).length}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="flex items-center gap-1">
        <IconButton label="전체 원본↔수정본 바꾸기" icon={<ArrowLeftRight className="size-4" />} onClick={onSwapAll} />
        <FileButtons look="icon" onFiles={onFiles} />
        <IconButton label="사진 비우기" icon={<Trash2 className="size-4" />} onClick={onClear} />
      </div>
    </div>
  )
}

function PairGrid({ board, onCheck, ...actions }: PairActions & { readonly board: Board; readonly onCheck: () => void }) {
  return (
    <>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {board.pairs.map((pair) => (
          <PairCard key={pair.key} pair={pair} {...actions} />
        ))}
      </ul>
      {board.unmatched.length > 0 && (
        <button type="button" className="self-center rounded-full px-4 py-3 text-sm text-check underline-offset-4 hover:underline" onClick={onCheck}>
          짝 없음 {board.unmatched.length}
        </button>
      )}
    </>
  )
}

function pairsIn(section: Section, { pairs }: Board): readonly BoardPair[] {
  if (section === 'check') return pairs.filter(({ needsCheck }) => needsCheck)
  if (section === 'redo') return pairs.filter(({ verdict }) => verdict === 'redo')
  return pairs
}
