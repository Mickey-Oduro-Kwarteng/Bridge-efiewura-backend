import { cn } from '@/lib/cn'

type Props = { size?: 'sm' | 'md'; tone?: 'brand' | 'white'; className?: string }

/** Decorative: put a text label (or aria-busy) next to it. */
export function Spinner({ size = 'md', tone = 'brand', className }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block flex-none animate-spin rounded-full border-solid',
        size === 'md' ? 'size-[22px] border-[2.5px]' : 'size-4 border-2',
        tone === 'brand' ? 'border-t-brand border-[#D5DBEE]' : 'border-white/30 border-t-white',
        className,
      )}
    />
  )
}
