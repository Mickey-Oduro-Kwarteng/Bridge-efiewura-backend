import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Spinner } from '../feedback/Spinner'
import { buttonClass, type ButtonStyle } from './button-styles'

type Props = ButtonHTMLAttributes<HTMLButtonElement> &
  ButtonStyle & {
    /** Shows a spinner and blocks clicks (the label stays, so the width doesn't jump). */
    loading?: boolean
    children: ReactNode
  }

export function Button({
  variant,
  size,
  block,
  loading,
  disabled,
  className,
  type = 'button',
  children,
  ...rest
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, block }, className)}
      {...rest}
    >
      {loading && <Spinner size="sm" tone={variant === 'primary' ? 'white' : 'brand'} />}
      {children}
    </button>
  )
}
