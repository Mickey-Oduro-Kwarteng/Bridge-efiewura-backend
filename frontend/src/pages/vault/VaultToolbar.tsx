/** Search (runs in the browser; "/" jumps to it) and the All / Needs attention filter. */
import { useEffect, useRef } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { IconButton, InputBox } from '@/ui'

export type VaultFilter = 'all' | 'attention'

type Props = {
  query: string
  onQuery(q: string): void
  filter: VaultFilter
  onFilter(f: VaultFilter): void
  counts: { all: number; attention: number }
}

export function VaultToolbar({ query, onQuery, filter, onFilter, counts }: Props) {
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest('input, textarea, [contenteditable]')
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const pill = (f: VaultFilter, label: string, n: number) => (
    <button
      type="button"
      aria-pressed={filter === f}
      onClick={() => onFilter(f)}
      className={cn(
        'h-[30px] rounded-full border px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors',
        filter === f ? 'border-ink bg-ink text-white' : 'border-edge text-ink-2 hover:bg-hover',
      )}
    >
      {label} · {n}
    </button>
  )

  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-3">
      <InputBox
        icon={<Search />}
        size="sm"
        className="h-[42px]! w-full md:max-w-[420px] md:flex-1"
        trailing={
          query ? (
            <IconButton size="sm" label="Clear search" onClick={() => onQuery('')}>
              <X />
            </IconButton>
          ) : (
            <kbd className="border-line text-muted hidden rounded-md border px-1.5 py-0.5 font-mono text-[11px] md:inline">
              /
            </kbd>
          )
        }
      >
        <input
          ref={input}
          type="search"
          aria-label="Search passwords"
          placeholder="Search passwords"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onQuery('')}
        />
      </InputBox>
      <div className="flex gap-1.5" role="group" aria-label="Show">
        {pill('all', 'All', counts.all)}
        {pill('attention', 'Needs attention', counts.attention)}
      </div>
    </div>
  )
}
