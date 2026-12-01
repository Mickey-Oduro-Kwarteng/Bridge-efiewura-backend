import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type ChipTone = 'brand' | 'ok' | 'warn' | 'bad'

const TONES: Record<ChipTone, string> = {
  brand: 'bg-brand-soft text-brand',
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
}

/** A small rounded label (the vault table's strength column). */
export function Chip({
  tone = 'brand',
  icon,
  children,
}: {
  tone?: ChipTone
  icon?: ReactNode
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-[5px] rounded-full px-[9px] text-xs font-semibold whitespace-nowrap [&_svg]:size-[13px]',
        TONES[tone],
      )}
    >
      {icon}
      {children}
    </span>
  )
}
