import type { ReactNode } from 'react'
import { CloudOff, RotateCw } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Button } from '../button/Button'
import { BigIcon } from './BigIcon'

type Props = {
  title?: string
  children?: ReactNode
  /** Shows a "Try again" button. */
  onRetry?: () => void
  retrying?: boolean
  icon?: ReactNode
  /** Other actions next to "Try again". */
  actions?: ReactNode
  className?: string
}

/** Something failed to load: says so plainly and offers a retry. */
export function ErrorState({
  title = "Couldn't load this",
  children = 'Check your connection and try again.',
  onRetry,
  retrying,
  icon = <CloudOff />,
  actions,
  className,
}: Props) {
  return (
    <div role="alert" className={cn('grid justify-items-center px-8 py-12 text-center', className)}>
      <BigIcon tone="bad">{icon}</BigIcon>
      <h2 className="font-display mt-4 mb-1.5 text-[23px] font-extrabold tracking-[-0.3px]">
        {title}
      </h2>
      <p className="text-ink-2 mb-5 max-w-[420px] text-[14.5px] leading-normal">{children}</p>
      {(onRetry || actions) && (
        <div className="flex flex-wrap justify-center gap-2.5">
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} loading={retrying}>
              {!retrying && <RotateCw />}
              Try again
            </Button>
          )}
          {actions}
        </div>
      )}
    </div>
  )
}
