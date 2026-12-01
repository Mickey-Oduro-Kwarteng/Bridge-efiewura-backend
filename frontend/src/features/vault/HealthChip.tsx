import { Copy, ShieldCheck, TriangleAlert } from 'lucide-react'
import type { ItemHealth } from '@/vault/health'
import { Chip } from '@/ui'

/** Strong / Weak / Reused, for the vault table. */
export function HealthChip({ health }: { health: ItemHealth | undefined }) {
  switch (health?.health) {
    case 'strong':
      return (
        <Chip tone="ok" icon={<ShieldCheck />}>
          Strong
        </Chip>
      )
    case 'weak':
      return (
        <Chip tone="warn" icon={<TriangleAlert />}>
          Weak
        </Chip>
      )
    case 'reused':
      return (
        <Chip tone="bad" icon={<Copy />}>
          Reused
        </Chip>
      )
    default:
      return <span className="text-muted text-[13px]">—</span>
  }
}
