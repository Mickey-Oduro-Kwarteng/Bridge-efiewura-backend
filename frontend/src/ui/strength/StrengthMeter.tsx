import { cn } from '@/lib/cn'
import { STRENGTH_COLORS, STRENGTH_LABELS, type Score } from './strength'

type Props = {
  score: Score
  /** 'bar': four short segments + label in a row. 'full': segments across the width, no label. */
  variant?: 'bar' | 'full'
  /** Overrides the standard word (e.g. "Strong, but reused"). */
  label?: string
  className?: string
}

/** Four segments that fill and colour with the score. */
export function StrengthMeter({ score, variant = 'bar', label, className }: Props) {
  const text = label ?? STRENGTH_LABELS[score]
  const segments = [1, 2, 3, 4].map((n) => (
    <i
      key={n}
      className={cn(
        'block h-[5px] rounded-full transition-colors duration-250',
        variant === 'bar' && 'w-[34px]',
      )}
      style={{ background: n <= score ? STRENGTH_COLORS[score] : 'var(--color-track)' }}
    />
  ))

  if (variant === 'full') {
    return (
      <div
        role="meter"
        aria-label="Password strength"
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={score}
        aria-valuetext={text}
        className={cn('grid grid-cols-4 gap-[5px]', className)}
      >
        {segments}
      </div>
    )
  }
  return (
    <div
      role="meter"
      aria-label="Password strength"
      aria-valuemin={0}
      aria-valuemax={4}
      aria-valuenow={score}
      aria-valuetext={text}
      className={cn('text-muted flex items-center gap-2.5 text-[13px]', className)}
    >
      <span className="flex gap-1">{segments}</span>
      <span aria-hidden="true">{text}</span>
    </div>
  )
}
