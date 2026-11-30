import { cn } from '@/lib/cn'
import { initials } from '@/lib/initials'

type Props = { name: string; size?: 'sm' | 'lg'; className?: string }

/** Initials on the brand gradient. */
export function Avatar({ name, size = 'sm', className }: Props) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'to-brand grid flex-none place-items-center rounded-full bg-linear-135 from-[#3550FF] font-bold text-white',
        size === 'sm' ? 'size-9 text-[13px]' : 'size-16 text-[21px]',
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
