import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = {
  /** Leading icon (lucide), decorative. */
  icon?: ReactNode
  /** Trailing controls inside the box (show/hide, copy…). */
  trailing?: ReactNode
  invalid?: boolean
  multiline?: boolean
  /** 'auth' is 46px tall (sign-in pages), 'md' 48px, 'sm' 44px. */
  size?: 'sm' | 'md' | 'auth'
  className?: string
  children: ReactNode
}

/** The soft grey field box. The focus ring sits on the box, not the input. */
export function InputBox({
  icon,
  trailing,
  invalid,
  multiline,
  size = 'md',
  className,
  children,
}: Props) {
  return (
    <div
      className={cn(
        'rounded-control bg-field flex gap-2.5 border px-3.5 transition-[box-shadow,border-color] duration-150',
        'focus-within:shadow-focus focus-within:border-transparent',
        '[&_input]:min-w-0 [&_input]:flex-1 [&_input]:bg-transparent [&_input]:text-[15px] [&_input]:outline-none',
        '[&_textarea]:min-w-0 [&_textarea]:flex-1 [&_textarea]:resize-none [&_textarea]:bg-transparent [&_textarea]:text-[15px] [&_textarea]:outline-none',
        '[&_::placeholder]:text-muted',
        multiline
          ? 'items-start py-3'
          : cn('items-center', size === 'sm' ? 'h-11' : size === 'auth' ? 'h-[46px]' : 'h-12'),
        invalid
          ? 'border-bad focus-within:shadow-[0_0_0_4px_var(--color-bad-soft)]'
          : 'border-field',
        className,
      )}
    >
      {icon && <span className="text-muted flex-none [&_svg]:size-[18px]">{icon}</span>}
      {children}
      {trailing && <span className="-mr-1.5 flex flex-none items-center">{trailing}</span>}
    </div>
  )
}
