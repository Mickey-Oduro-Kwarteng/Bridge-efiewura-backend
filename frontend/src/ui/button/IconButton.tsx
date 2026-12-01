import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  /** Required: read out by screen readers and shown as a tooltip. */
  label: string
  size?: 'sm' | 'md'
  /** 'onBlue' for the blue sidebar. */
  tone?: 'default' | 'onBlue'
  children: ReactNode
}

/** A square icon-only button (copy, show, more…). */
export function IconButton({
  label,
  size = 'md',
  tone = 'default',
  className,
  type = 'button',
  children,
  ...rest
}: Props) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid flex-none place-items-center rounded-[10px] transition-colors duration-150',
        'disabled:pointer-events-none disabled:opacity-50',
        size === 'md' ? 'size-9 [&_svg]:size-[18px]' : 'size-8 [&_svg]:size-[17px]',
        tone === 'default'
          ? 'text-muted hover:bg-hover hover:text-ink'
          : 'text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-white',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
