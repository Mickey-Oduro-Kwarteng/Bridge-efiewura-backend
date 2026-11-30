import { cn } from '@/lib/cn'
import { Mark } from './Mark'

type Props = {
  /** 'brand' on light backgrounds, 'white' on the blue sidebar. */
  tone?: 'brand' | 'white'
  /** Extra classes for the wordmark (the sidebar fades it out when collapsed). */
  wordmarkClassName?: string
  className?: string
}

/** Mark + "Bridge / Efiewura" wordmark. */
export function Logo({ tone = 'brand', wordmarkClassName, className }: Props) {
  return (
    <span
      className={cn(
        'flex items-center gap-[11px]',
        tone === 'brand' ? 'text-brand' : 'text-white',
        className,
      )}
    >
      <Mark className="size-[34px] flex-none" />
      <span className={cn('leading-none whitespace-nowrap', wordmarkClassName)}>
        <small className="mb-[3px] block text-[10px] font-bold tracking-[0.18em] uppercase opacity-60">
          Bridge
        </small>
        <b className="font-display text-[19px] font-extrabold tracking-[-0.3px]">Efiewura</b>
      </span>
    </span>
  )
}
