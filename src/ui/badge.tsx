import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import type { Verdict } from '../review/records.ts'

const TONES = {
  pass: 'text-pass',
  redo: 'text-redo',
  check: 'text-check',
} as const

export function Badge({ tone, children }: { readonly tone: keyof typeof TONES; readonly children: ReactNode }) {
  return <span className={cn('inline-flex h-6 shrink-0 items-center rounded-full bg-current/10 px-2 text-xs font-medium whitespace-nowrap', TONES[tone])}>{children}</span>
}

export function VerdictBadge({ verdict }: { readonly verdict: Verdict | null }) {
  if (!verdict) return null
  return <Badge tone={verdict}>{verdict === 'pass' ? '통과' : '재수정'}</Badge>
}
