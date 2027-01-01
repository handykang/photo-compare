import type { Progress } from '../app/photos-state.ts'

export function ProgressLine({ progress }: { readonly progress: Progress }) {
  const share = progress.step === 'reading' ? progress.done / progress.total : progress.share
  const label = progress.step === 'reading' ? `사진 읽는 중 ${progress.done}/${progress.total}` : '짝 찾는 중'
  return (
    <div className="mx-auto w-full max-w-sm space-y-3 text-center">
      <p className="text-sm tabular-nums">{label}</p>
      <progress className="progress-line block h-1 w-full" aria-label={label} value={share} max={1} />
    </div>
  )
}
