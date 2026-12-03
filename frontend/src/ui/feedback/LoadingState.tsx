import { cn } from '@/lib/cn'
import { Spinner } from './Spinner'

type Props = { label?: string; fullScreen?: boolean; className?: string }

/** Spinner + words, centred. `fullScreen` while the app works out who is signed in. */
export function LoadingState({ label = 'Loading…', fullScreen, className }: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'text-muted grid place-items-center gap-3 text-sm',
        fullScreen ? 'min-h-dvh' : 'py-16',
        className,
      )}
    >
      <div className="grid justify-items-center gap-3">
        <Spinner />
        <span>{label}</span>
      </div>
    </div>
  )
}
