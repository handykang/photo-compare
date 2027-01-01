import { Moon, Sun } from 'lucide-react'
import { TooltipProvider } from '@/components/motion/tooltip'
import { useHydrated } from '@/lib/hooks/use-hydrated'
import { DropArea } from '../ui/drop-area.tsx'
import { IconButton } from '../ui/icon-button.tsx'
import { ProblemNotice } from '../ui/problem-notice.tsx'
import { ProgressLine } from '../ui/progress-line.tsx'
import { StartScreen } from '../ui/start-screen.tsx'
import { StorageNote } from '../ui/storage-note.tsx'
import { useEarlyPress } from './use-early-press.ts'
import { useOpenPair } from './use-open-pair.ts'
import { usePhotos } from './use-photos.ts'
import { useRecords } from './use-records.ts'
import { useTheme } from './use-theme.ts'

const loadDemo = () => import('../demo/create-demo.ts')

export function App() {
  const { photos, proposed, problems, progress, hasFailed, workspace, addFiles, reportFailure, comparePair, dismissProblems, clearPhotos } = usePhotos()
  const { records, isSaved, changeRecords } = useRecords()
  const openPair = useOpenPair()
  const isHydrated = useHydrated()
  useEarlyPress()
  const openDemo = async () => {
    const files = await loadDemo().then(({ createDemoFiles }) => createDemoFiles(), () => null)
    if (files) await addFiles(files)
    else reportFailure()
  }
  const hasPhotos = photos.length > 0

  return (
    <TooltipProvider>
      <div inert={openPair.openKey !== null} className="mx-auto flex min-h-dvh max-w-[1600px] flex-col px-4 md:px-8">
        <TopBar />
        <main className="flex flex-1 flex-col gap-6 pt-2">
          <ProblemNotice problems={problems} onDismiss={dismissProblems} />
          {hasFailed && (
            <p role="alert" className="text-center text-sm text-redo">
              사진을 분석하지 못함 · 다시 넣어 주세요
            </p>
          )}
          {progress && <div className={hasPhotos ? 'py-2' : 'my-auto'}><ProgressLine progress={progress} /></div>}
          {!hasPhotos && !progress && <StartScreen onFiles={addFiles} onDemo={openDemo} />}
          {hasPhotos && workspace && (
            <workspace.Workspace
              photos={photos}
              proposed={proposed}
              records={records}
              changeRecords={changeRecords}
              {...openPair}
              comparePair={comparePair}
              onFiles={addFiles}
              onClear={clearPhotos}
            />
          )}
        </main>
        <StorageNote count={isHydrated ? Object.keys(records).length : 0} isSaved={isSaved} onErase={() => changeRecords(() => ({}))} />
      </div>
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
        icon={
          <>
            <Sun className="hidden size-4 dark:block" />
            <Moon className="size-4 dark:hidden" />
          </>
        }
        onClick={toggleTheme}
      />
    </header>
  )
}
