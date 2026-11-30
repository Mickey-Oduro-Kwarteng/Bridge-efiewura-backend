import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = {
  label: ReactNode
  value: number
  min: number
  max: number
  step?: number
  onChange(value: number): void
  /** How the value is shown next to the label (default: the number). */
  format?: (value: number) => ReactNode
  hint?: ReactNode
  className?: string
}

/** A labelled range slider in brand blue (generator length, idle timeout…). */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  hint,
  className,
}: Props) {
  const id = useId()
  return (
    <div className={cn('grid gap-2', className)}>
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-[14.5px] font-medium">
          {label}
          {hint && (
            <small className="text-muted mt-0.5 block text-[12.5px] font-normal">{hint}</small>
          )}
        </label>
        <output htmlFor={id} className="text-ink font-mono text-[15px] font-semibold tabular-nums">
          {format ? format(value) : value}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="accent-brand w-full"
      />
    </div>
  )
}
