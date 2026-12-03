import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/cn'

type Props<T extends string> = {
  label: string
  value: T
  onChange(value: T): void
  options: { value: T; label: string }[]
  icon?: ReactNode
  className?: string
}

/** A native dropdown in the field style (keyboard and screen readers work as usual). */
export function Select<T extends string>({
  label,
  value,
  onChange,
  options,
  icon,
  className,
}: Props<T>) {
  return (
    <label
      className={cn(
        'bg-field border-field text-ink-2 focus-within:shadow-focus rounded-control relative inline-flex h-10 items-center gap-2 border pr-9 pl-3 text-sm',
        className,
      )}
    >
      {icon && <span className="text-muted flex-none [&_svg]:size-4">{icon}</span>}
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="min-w-0 flex-1 cursor-pointer appearance-none bg-transparent pr-1 outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="text-muted pointer-events-none absolute right-3 size-4"
      />
    </label>
  )
}
