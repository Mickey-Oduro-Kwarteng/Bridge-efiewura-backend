import { cn } from '@/lib/cn'

type Props<T extends string> = {
  options: { value: T; label: string }[]
  value: T
  onChange(value: T): void
  label: string
  disabled?: boolean
}

/** A two- or three-way switch on a grey track (Staff / Admin). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled,
}: Props<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex gap-0.5 rounded-[11px] bg-[#F1F3F9] p-[3px]"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={disabled}
          onClick={() => o.value !== value && onChange(o.value)}
          className={cn(
            'h-8 rounded-lg px-3.5 text-[13.5px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
            o.value === value
              ? 'text-ink bg-white shadow-[0_1px_2px_rgba(10,15,46,0.1)]'
              : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
