import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role'> & {
  checked: boolean
  onChange(checked: boolean): void
  /** Give a label, or point aria-labelledby at visible text. */
  label?: string
}

/** An on/off switch (role="switch"). */
export function Toggle({ checked, onChange, label, className, ...rest }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-[26px] w-11 flex-none rounded-full transition-colors duration-200',
        'disabled:pointer-events-none disabled:opacity-50',
        checked ? 'bg-brand' : 'bg-switch-off',
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden="true"
        className={cn(
          'shadow-knob absolute top-[3px] left-[3px] size-5 rounded-full bg-white',
          'ease-soft transition-transform duration-250',
          checked && 'translate-x-[18px]',
        )}
      />
    </button>
  )
}
