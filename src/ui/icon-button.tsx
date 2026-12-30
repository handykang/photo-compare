import type { ReactNode } from 'react'
import { Button, type ButtonProps } from '@/components/motion/button/base'
import { Tooltip } from '@/components/motion/tooltip'
import { cn } from '@/lib/utils'

interface IconButtonProps extends Omit<ButtonProps, 'children' | 'size' | 'aria-label'> {
  readonly label: string
  readonly shortcut?: string
  readonly icon: ReactNode
}

export function IconButton({ label, shortcut, icon, className, variant = 'ghost', ...props }: IconButtonProps) {
  return (
    <Tooltip
      content={
        <span className="flex items-center gap-2 whitespace-nowrap">
          {label}
          {shortcut && <kbd className="rounded border border-current/25 px-1 font-sans text-[11px]">{shortcut}</kbd>}
        </span>
      }
    >
      <Button variant={variant} size="icon" aria-label={label} aria-keyshortcuts={shortcut} className={cn('size-10 shrink-0 md:size-9', className)} {...props}>
        {icon}
      </Button>
    </Tooltip>
  )
}
