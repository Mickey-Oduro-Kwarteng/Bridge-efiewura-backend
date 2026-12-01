/**
 * The three tiles joined into one rounded bar with gradient dividers (desktop).
 * On a phone: a blue band and the health row, full width; the quick password is left out.
 */
import type { HealthSummary } from '@/vault/health'
import { HealthTile } from './HealthTile'
import { HeroTile } from './HeroTile'
import { QuickTile } from './QuickTile'

type Props = { count: number; summary: HealthSummary; onReview(): void }

export function TilesBar({ count, summary, onReview }: Props) {
  return (
    <div className="md:border-line -mx-5 mb-4 grid overflow-hidden md:mx-0 md:mb-[26px] md:grid-cols-[5fr_4fr_3fr] md:rounded-[22px] md:border md:bg-[linear-gradient(90deg,#FFFFFF_40%,#F3F5FF_100%)] md:shadow-[0_1px_2px_rgba(10,15,46,0.04),0_22px_40px_-32px_rgba(2,8,135,0.45)]">
      <HeroTile count={count} />
      <HealthTile summary={summary} onReview={onReview} />
      <QuickTile />
    </div>
  )
}
