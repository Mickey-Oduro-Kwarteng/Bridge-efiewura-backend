import type { ReactNode } from 'react'
import { STRENGTH_COLORS, STRENGTH_LABELS, type Score } from './strength'

type Props = {
  score: Score
  /** Headline next to the ring (default: the standard word). */
  title?: string
  /** Colour override, e.g. red for a strong-but-reused password. */
  color?: string
  children?: ReactNode
}

const R = 26
const C = 2 * Math.PI * R

/** The password page's ring: "3/4" in a circle, a headline, and advice underneath. */
export function StrengthRing({ score, title, color, children }: Props) {
  const stroke = color ?? STRENGTH_COLORS[score]
  const word = title ?? STRENGTH_LABELS[score]
  return (
    <div className="flex items-center gap-4">
      <div
        className="relative size-16 flex-none"
        role="img"
        aria-label={`Strength ${score} of 4: ${word}`}
      >
        <svg viewBox="0 0 64 64" className="size-16 -rotate-90" aria-hidden="true">
          <circle cx="32" cy="32" r={R} fill="none" stroke="var(--color-track)" strokeWidth="6" />
          <circle
            cx="32"
            cy="32"
            r={R}
            fill="none"
            stroke={stroke}
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${(score / 4) * C} ${C}`}
            className="ease-soft transition-[stroke-dasharray] duration-500"
          />
        </svg>
        <span
          aria-hidden="true"
          className="font-display absolute inset-0 grid place-items-center text-[17px] font-extrabold"
        >
          {score}/4
        </span>
      </div>
      <div>
        <b className="block text-[15px]">{word}</b>
        {children && <p className="text-ink-2 mt-[3px] text-[13px] leading-normal">{children}</p>}
      </div>
    </div>
  )
}
