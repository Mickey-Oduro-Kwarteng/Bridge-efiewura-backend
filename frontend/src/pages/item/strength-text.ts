/** How a password's strength is described on its page: ring, meter and advice agree. */
import type { ItemHealth } from '@/vault/health'
import { STRENGTH_COLORS, STRENGTH_LABELS } from '@/ui'

export type StrengthText = { title: string; color: string; advice: string }

export function strengthText(h: ItemHealth): StrengthText {
  if (h.health === 'none')
    return { title: 'No password saved', color: STRENGTH_COLORS[0], advice: 'Add one with Edit.' }
  if (h.health === 'reused') {
    const others = h.reusedWith.filter(Boolean).join(', ') || 'another login'
    return {
      title: h.score >= 3 ? 'Strong, but reused' : 'Weak, and reused',
      color: 'var(--color-bad)',
      advice: `Also used for ${others}, so one leak opens both.`,
    }
  }
  if (h.health === 'weak')
    return {
      title: STRENGTH_LABELS[h.score],
      color: STRENGTH_COLORS[h.score],
      advice: 'Short and easy to guess.',
    }
  return {
    title: STRENGTH_LABELS[h.score],
    color: STRENGTH_COLORS[h.score],
    advice: 'Long, random and used nowhere else.',
  }
}
