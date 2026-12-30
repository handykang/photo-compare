import { Moon, Sun, Trash2, ArrowLeftRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/motion/tabs'
import { TooltipProvider } from '@/components/motion/tooltip'
import { createDemoFiles } from '../demo/create-demo.ts'
import { buildBoard, joinPhotos, swapRoles, type Board, type BoardPair } from '../review/board.ts'
import { mergeRecords, type ReviewRecord } from '../review/records.ts'
import { CheckPanel } from '../ui/check-panel.tsx'
import { DropArea } from '../ui/drop-area.tsx'
import { FileButtons } from '../ui/file-buttons.tsx'
import { IconButton } from '../ui/icon-button.tsx'
import { PairCard, type PairActions } from '../ui/pair-card.tsx'
import { ProblemNotice } from '../ui/problem-notice.tsx'
import { ProgressLine } from '../ui/progress-line.tsx'
import { RedoPanel } from '../ui/redo-panel.tsx'
import { StartScreen } from '../ui/start-screen.tsx'
import { StorageNote } from '../ui/storage-note.tsx'
import { CompareView } from '../viewer/compare-view.tsx'
import type { StageLayout } from '../viewer/stage-controller.ts'
import { useOpenPair } from './use-open-pair.ts'
import { usePhotos } from './use-photos.ts'
import { useRecords } from './use-records.ts'
import { useTheme } from './use-theme.ts'

type Section = 'all' | 'check' | 'redo'

export function App() {
  const { photos, proposed, problems, progress, hasFailed, addFiles, comparePair, dismissProblems, clearPhotos } = usePhotos()
  const { records, isSaved, changeRecords } = useRecords()
  const [section, setSection] = useState<Section>('all')
  const [layout, setLayout] = useState<StageLayout>('side')
  const { openKey, openPair, closePair } = useOpenPair()
  const board = useMemo(() => buildBoard(photos, proposed, records), [photos, proposed, records])
  const shown = pairsIn(section, board)
  const changePair = (pair: BoardPair, change: Partial<ReviewRecord>) => changeRecords((current) => mergeRecords(current, { [pair.key]: change }))
  const actions: PairActions = {
    onOpen: openPair,
    onSwap: (pair) => changeRecords((current) => swapRoles(current, [pair])),
    onSplit: (pair) => changePair(pair, { link: 'split' }),
    onConfirm: (pair) => changePair(pair, { link: 'joined' }),
  }
  const setMemo = (pair: BoardPair, memo: string) => changePair(pair, { memo })
  const isOpen = openKey !== null

  return (
    <TooltipProvider>
      <div inert={isOpen} className="mx-auto flex min-h-dvh max-w-[1600px] flex-col px-4 md:px-8">
        <TopBar />
        <main className="flex flex-1 flex-col gap-6 pt-2">
          <ProblemNotice problems={problems} onDismiss={dismissProblems} />
          {hasFailed && (
            <p role="alert" className="text-center text-sm text-redo">
              사진을 분석하지 못함 · 다시 넣어 주세요
            </p>
          )}
          {progress && <div className={photos.length > 0 ? 'py-2' : 'my-auto'}><ProgressLine progress={progress} /></div>}
          {photos.length === 0 && !progress && <StartScreen onFiles={addFiles} onDemo={() => createDemoFiles().then(addFiles)} />}
          {photos.length > 0 && (
            <>
              <SectionBar
                board={board}
                section={section}
                onSection={setSection}
                onFiles={addFiles}
                onSwapAll={() => changeRecords((current) => swapRoles(current, board.pairs))}
                onClear={clearPhotos}
              />
              {section === 'all' && <PairGrid board={board} {...actions} onCheck={() => setSection('check')} />}
              {section === 'check' && <CheckPanel board={board} {...actions} onJoin={(a, b) => changeRecords((current) => joinPhotos(board, current, a, b))} />}
              {section === 'redo' && <RedoPanel pairs={shown} onOpen={openPair} onMemo={setMemo} />}
            </>
          )}
        </main>
        <StorageNote count={Object.keys(records).length} isSaved={isSaved} onErase={() => changeRecords(() => ({}))} />
      </div>
      {isOpen && (
        <CompareView
          pairs={board.pairs}
          startOrder={(shown.some(({ key }) => key === openKey) ? shown : board.pairs).map(({ key }) => key)}
          startKey={openKey}
          layout={layout}
          onLayout={setLayout}
          comparePair={comparePair}
          onVerdict={(pair, verdict) => changePair(pair, { verdict })}
          onMemo={setMemo}
          onSwap={actions.onSwap}
          onClose={closePair}
        />
      )}
      <DropArea onFiles={addFiles} />
    </TooltipProvider>
  )
}

function TopBar() {
  const { theme, toggleTheme } = useTheme()
  return (
    <header className="flex h-16 items-center justify-between">
      <span className="font-semibold tracking-tight">사진 비교</span>
      <IconButton
        label={theme === 'dark' ? '밝은 테마' : '어두운 테마'}
        icon={theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        onClick={toggleTheme}
      />
    </header>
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
