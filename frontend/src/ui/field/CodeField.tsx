/**
 * The 6-digit code from an email. One real input (so paste, the phone's "from Messages/Mail"
 * autofill and screen readers all work) drawn as six boxes. Calls `onComplete` once all six
 * digits are in, so the form can submit without a click. While `busy` (checking a code) it turns
 * read-only rather than disabled, so it keeps focus for the next try.
 */
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { cn } from '@/lib/cn'
import { FieldFrame } from './FieldFrame'
import { hintId } from './hint-id'

const LENGTH = 6

type Props = {
  label: string
  value: string
  onChange(value: string): void
  onComplete?(value: string): void
  hint?: string
  error?: string
  /** Checking a code: typing pauses, focus stays. */
  busy?: boolean
  autoFocus?: boolean
  className?: string
}

export function CodeField({
  label,
  value,
  onChange,
  onComplete,
  hint,
  error,
  busy,
  autoFocus,
  className,
}: Props) {
  const id = useId()
  const ref = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)

  // autoFocus can land before React listens for focus events: read the real state once mounted.
  useEffect(() => {
    if (document.activeElement === ref.current) setFocused(true)
  }, [])
  const active = Math.min(value.length, LENGTH - 1)

  function change(e: ChangeEvent<HTMLInputElement>) {
    // Pasted codes often come as "042 917" or with a trailing newline.
    const next = e.target.value.replace(/\D/g, '').slice(0, LENGTH)
    onChange(next)
    if (next.length === LENGTH && next !== value) onComplete?.(next)
  }

  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} className={className}>
      <div className="relative">
        <div aria-hidden="true" className="grid grid-cols-6 gap-2">
          {Array.from({ length: LENGTH }, (_, i) => (
            <span
              key={i}
              className={cn(
                'rounded-control bg-field text-ink grid h-[52px] place-items-center border font-mono text-[22px] font-semibold transition-[box-shadow,border-color] duration-150',
                error ? 'border-bad' : 'border-field',
                focused && i === active && !busy && 'shadow-focus border-brand bg-white',
                busy && 'opacity-60',
              )}
            >
              {value[i] ?? ''}
            </span>
          ))}
        </div>
        <input
          ref={ref}
          id={id}
          value={value}
          onChange={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={LENGTH}
          readOnly={busy}
          aria-busy={busy || undefined}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? hintId(id) : undefined}
          className="absolute inset-0 h-full w-full cursor-text opacity-0"
        />
      </div>
    </FieldFrame>
  )
}
