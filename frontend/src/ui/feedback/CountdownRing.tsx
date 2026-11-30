type Props = {
  /** 1 = full, 0 = empty. */
  fraction: number
  /** Pixel size of the square. */
  size?: number
  color?: string
  /** Colour of the empty track. */
  track?: string
  className?: string
}

const R = 15
const C = 2 * Math.PI * R

/** A thin ring that empties as time runs out (clipboard toast, auto-lock). Decorative. */
export function CountdownRing({
  fraction,
  size = 30,
  color = 'var(--color-signal-light)',
  track = 'rgb(255 255 255 / 0.18)',
  className,
}: Props) {
  const f = Math.max(0, Math.min(1, fraction))
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true" className={className}>
      <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" stroke={track} />
      <circle
        cx="18"
        cy="18"
        r={R}
        fill="none"
        strokeWidth="3"
        stroke={color}
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - f)}
        transform="rotate(-90 18 18)"
        className="transition-[stroke-dashoffset] duration-1000 ease-linear"
      />
    </svg>
  )
}
