import { cn } from '@/lib/cn'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link' | 'onBlue'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none ' +
  'transition-[transform,filter,background-color,color] duration-150 active:translate-y-px ' +
  'disabled:pointer-events-none disabled:opacity-55 [&_svg]:size-[17px] [&_svg]:flex-none'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white shadow-btn hover:brightness-[1.12]',
  secondary: 'border border-[#E1E5EF] bg-white text-ink hover:bg-hover',
  ghost: 'bg-transparent text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'bg-bad-soft text-bad hover:brightness-[0.97]',
  link: 'h-auto! rounded-none! bg-transparent p-0! text-brand hover:underline underline-offset-2',
  onBlue: 'bg-white text-brand hover:bg-brand-tint',
}

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-[34px] rounded-[10px] px-3 text-[13px]',
  md: 'h-[42px] rounded-control px-[18px] text-sm',
  lg: 'h-12 rounded-tile px-[18px] text-[15px]',
}

export type ButtonStyle = { variant?: ButtonVariant; size?: ButtonSize; block?: boolean }

/** Button classes, for things that look like buttons but aren't (<Link>, <a>). */
export function buttonClass(
  { variant = 'primary', size = 'md', block }: ButtonStyle = {},
  extra?: string,
) {
  return cn(
    BASE,
    SIZES[size],
    VARIANTS[variant],
    variant === 'ghost' && size === 'md' && 'px-3',
    block && 'w-full',
    extra,
  )
}
