import { cn } from '@/lib/cn'

type Tab<T extends string> = { value: T; label: string; count?: number }

type Props<T extends string> = {
  tabs: Tab<T>[]
  value: T
  onChange(value: T): void
  label: string
}

/** A row of filter tabs ("Everyone · Active · Locked"). Soft blue when selected. */
export function Tabs<T extends string>({ tabs, value, onChange, label }: Props<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex [scrollbar-width:none] gap-1 overflow-x-auto"
    >
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cn(
            'h-[34px] flex-none rounded-[10px] px-3 text-[13.5px] font-semibold whitespace-nowrap transition-colors',
            t.value === value
              ? 'bg-brand-soft text-brand'
              : 'text-muted hover:bg-hover hover:text-ink',
          )}
        >
          {t.label}
          {t.count !== undefined && ` · ${t.count}`}
        </button>
      ))}
    </div>
  )
}
