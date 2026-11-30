import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = {
  tone?: 'brand' | 'ok' | 'bad'
  size?: 'md' | 'lg'
  className?: string
  children: ReactNode
}

/** The large rounded icon at the top of a message ("Check your email", "Page not found"…). */
export function BigIcon({ tone = 'brand', size = 'md', className, children }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'mx-auto grid place-items-center',
        size === 'md'
          ? 'size-[72px] rounded-[22px] [&_svg]:size-8'
          : 'size-[88px] rounded-[26px] [&_svg]:size-[38px]',
        tone === 'brand' && 'bg-brand-soft text-brand',
        tone === 'ok' && 'bg-ok-soft text-ok',
        tone === 'bad' && 'bg-bad-soft text-bad',
        className,
      )}
    >
      {children}
    </span>
  )
}
