import { X } from 'lucide-react'
import type { PhotoProblem, ProblemReason } from '../photos/photo.ts'
import { IconButton } from './icon-button.tsx'

const REASONS: Record<ProblemReason, string> = {
  unsupported: '이 브라우저에서 열 수 없는 형식',
  unreadable: '파일이 손상됨',
  duplicate: '이미 넣은 사진',
}

interface ProblemNoticeProps {
  readonly problems: readonly PhotoProblem[]
  readonly onDismiss: () => void
}

export function ProblemNotice({ problems, onDismiss }: ProblemNoticeProps) {
  if (problems.length === 0) return null
  const groups = (Object.keys(REASONS) as ProblemReason[]).flatMap((reason) => {
    const names = problems.filter((problem) => problem.reason === reason).map(({ name }) => name)
    return names.length > 0 ? [{ reason, names }] : []
  })
  return (
    <section role="alert" aria-label="넣지 못한 파일" className="flex items-start gap-3 rounded-2xl border border-check/30 bg-check/5 py-2 pr-2 pl-4 text-sm">
      <ul className="max-h-40 min-w-0 flex-1 space-y-1 overflow-y-auto py-1.5">
        {groups.map(({ reason, names }) => (
          <li key={reason} className="break-all">
            <span className="font-medium text-check">
              {REASONS[reason]} {names.length}
            </span>{' '}
            {names.join(', ')}
          </li>
        ))}
      </ul>
      <IconButton label="닫기" icon={<X className="size-4" />} onClick={onDismiss} />
    </section>
  )
}
