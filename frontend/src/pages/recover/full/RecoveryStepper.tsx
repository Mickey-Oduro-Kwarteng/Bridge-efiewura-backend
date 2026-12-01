import { cn } from '@/lib/cn'

export type StepState = 'done' | 'now' | 'fail' | 'todo'
const LABELS = ['Request sent', 'Admin check', 'New password', 'Face ID']

/** Four short bars with labels: where this full recovery is. */
export function RecoveryStepper({ states }: { states: StepState[] }) {
  return (
    <ol className="mb-5 grid grid-cols-4 gap-1.5" aria-label="Recovery steps">
      {LABELS.map((label, i) => {
        const s = states[i] ?? 'todo'
        return (
          <li
            key={label}
            aria-current={s === 'now' ? 'step' : undefined}
            className={cn(
              'text-[11px] font-medium before:mb-2 before:block before:h-1 before:rounded-full md:text-xs',
              s === 'done' && 'text-ink-2 before:bg-ok',
              s === 'now' && 'text-ink before:bg-brand font-semibold',
              s === 'fail' && 'text-bad before:bg-bad font-semibold',
              s === 'todo' && 'text-muted before:bg-track',
            )}
          >
            {label}
          </li>
        )
      })}
    </ol>
  )
}
