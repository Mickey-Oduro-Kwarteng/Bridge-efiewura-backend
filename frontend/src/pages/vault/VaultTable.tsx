/** Every password as a table on desktop, a plain list on a phone. */
import type { ItemHealth } from '@/vault/health'
import type { DecryptedItem } from '@/vault/vault'
import { ROW_GRID, VaultRow } from './VaultRow'

type Props = {
  items: DecryptedItem[]
  health: Map<string, ItemHealth>
  /** Shown when nothing is left after search/filter. */
  emptyText: string
}

export function VaultTable({ items, health, emptyText }: Props) {
  return (
    <div role="list" aria-label="Passwords">
      <div
        aria-hidden="true"
        className={`${ROW_GRID} border-line text-muted hidden border-b px-3 pt-1 pb-2.5 text-xs font-semibold md:grid`}
      >
        <span />
        <span>Name</span>
        <span>Username</span>
        <span>Strength</span>
        <span className="text-right">Copy</span>
      </div>
      {items.map((item) => (
        <div role="listitem" key={item.id}>
          <VaultRow item={item} health={health.get(item.id)} />
        </div>
      ))}
      {!items.length && <p className="text-muted px-3 py-6 text-sm">{emptyText}</p>}
    </div>
  )
}
