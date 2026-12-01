/**
 * Password health, worked out here in the browser (the server can't read the passwords).
 *   weak    easy to guess (strength 2 or less out of 4)
 *   reused  the same password as another login: one leak opens both
 *   strong  neither
 *   none    no password saved, or the item can't be read
 * Reused wins over weak: it's the more urgent fix.
 */
import { passwordStrength } from '@/lib/master-password'
import type { DecryptedItem } from './vault'

export type Health = 'strong' | 'weak' | 'reused' | 'none'

export type ItemHealth = {
  health: Health
  /** 0–4, from the strength meter. */
  score: 0 | 1 | 2 | 3 | 4
  /** Names of the other logins with the same password. */
  reusedWith: string[]
}

const NONE: ItemHealth = { health: 'none', score: 0, reusedWith: [] }

export function vaultHealth(items: DecryptedItem[]): Map<string, ItemHealth> {
  const byPassword = new Map<string, DecryptedItem[]>()
  for (const item of items) {
    const pw = item.data?.password
    if (pw) byPassword.set(pw, [...(byPassword.get(pw) ?? []), item])
  }

  const result = new Map<string, ItemHealth>()
  for (const item of items) {
    const pw = item.data?.password
    if (!pw) {
      result.set(item.id, NONE)
      continue
    }
    const score = Math.max(1, passwordStrength(pw)) as ItemHealth['score']
    const reusedWith = byPassword
      .get(pw)!
      .filter((other) => other.id !== item.id)
      .map((other) => other.data?.site ?? '')
    const health: Health = reusedWith.length ? 'reused' : score <= 2 ? 'weak' : 'strong'
    result.set(item.id, { health, score, reusedWith })
  }
  return result
}

export const needsAttention = (h: ItemHealth | undefined) =>
  h?.health === 'weak' || h?.health === 'reused'

export type HealthSummary = { strong: number; weak: number; reused: number; attention: number }

export function summarise(health: Map<string, ItemHealth>): HealthSummary {
  const s: HealthSummary = { strong: 0, weak: 0, reused: 0, attention: 0 }
  for (const h of health.values()) {
    if (h.health === 'none') continue
    s[h.health] += 1
    if (needsAttention(h)) s.attention += 1
  }
  return s
}

/** Another saved login already uses this password (for the add/edit form's warning). */
export function reusedBy(items: DecryptedItem[], password: string, exceptId?: string): string[] {
  if (!password) return []
  return items
    .filter((i) => i.id !== exceptId && i.data?.password === password)
    .map((i) => i.data?.site ?? '')
}
