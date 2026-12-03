import { cn } from '@/lib/cn'

type Props = {
  label: string
  value: number | ''
  min: number
  max: number
  onChange(v: number | ''): void
}

/** A small number field that sits inside a sentence ("After [10] minutes…"). */
export function NumberBox({ label, value, min, max, onChange }: Props) {
  const invalid = value === '' || value < min || value > max
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      aria-invalid={invalid || undefined}
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(e.target.value === '' ? '' : Math.round(Number(e.target.value)))}
      className={cn(
        'bg-field rounded-control focus:shadow-focus h-10 w-[78px] border text-center font-semibold outline-none',
        invalid ? 'border-bad' : 'border-field',
      )}
    />
  )
}
