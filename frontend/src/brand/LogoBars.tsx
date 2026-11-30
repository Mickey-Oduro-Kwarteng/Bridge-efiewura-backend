import { useId } from 'react'

type Props = {
  className?: string
  /** Gradient ends. Defaults: the sign-in artwork (brand blue to bright blue). */
  from?: string
  to?: string
}

/** The mark's four bars drawn large: background artwork for sign-in pages and blue panels. */
export function LogoBars({ className, from = '#020887', to = '#3550FF' }: Props) {
  const gradient = useId()
  return (
    <svg viewBox="0 0 600 600" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor={from} />
          <stop offset="1" stopColor={to} />
        </linearGradient>
      </defs>
      <g strokeLinecap="round" strokeWidth={64} fill="none" stroke={`url(#${gradient})`}>
        <line x1="70" y1="270" x2="200" y2="140" />
        <line x1="90" y1="400" x2="320" y2="170" />
        <line x1="160" y1="480" x2="420" y2="220" />
        <line x1="290" y1="510" x2="500" y2="300" />
      </g>
    </svg>
  )
}
