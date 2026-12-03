/** How a 0–4 strength score is shown: same words and colours on every screen. */
export type Score = 0 | 1 | 2 | 3 | 4

export const STRENGTH_LABELS: Record<Score, string> = {
  0: 'No password yet',
  1: 'Weak',
  2: 'Fair',
  3: 'Strong',
  4: 'Very strong',
}

/** Bar/ring colour for a score (CSS colour, so it works in SVG strokes too). */
export const STRENGTH_COLORS: Record<Score, string> = {
  0: 'var(--color-track)',
  1: 'var(--color-bad)',
  2: 'var(--color-warn)',
  3: 'var(--color-brand)',
  4: 'var(--color-ok)',
}

/**
 * Turns a raw score into what's shown. Anything typed counts as at least "Weak", so the meter
 * never says "No password yet" while there is one.
 */
export function displayScore(raw: number, hasValue: boolean): Score {
  if (!hasValue) return 0
  return Math.max(1, Math.min(4, Math.round(raw))) as Score
}
