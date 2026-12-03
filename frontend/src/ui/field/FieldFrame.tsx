import type { ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { hintId } from './hint-id'

type Props = {
  id: string
  label: ReactNode
  /** Shown under the field. An error replaces the hint. */
  hint?: ReactNode
  error?: ReactNode
  /** Something on the label's right ("Forgot?", a counter…). */
  aside?: ReactNode
  className?: string
  children: ReactNode
}

/** Label + control + hint/error, wired for screen readers through the control's id. */
export function FieldFrame({ id, label, hint, error, aside, className, children }: Props) {
  const note = error ?? hint
  return (
    <div className={cn('grid gap-[7px]', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-ink-2 text-[13px] font-semibold">
          {label}
        </label>
        {aside}
      </div>
      {children}
      {note && (
        <p
          id={hintId(id)}
          role={error ? 'alert' : undefined}
          className={cn(
            'flex items-start gap-1.5 text-[12.5px] leading-snug',
            error ? 'text-bad font-medium' : 'text-muted',
          )}
        >
          {error && <CircleAlert aria-hidden="true" className="mt-px size-3.5 flex-none" />}
          {note}
        </p>
      )}
    </div>
  )
}
