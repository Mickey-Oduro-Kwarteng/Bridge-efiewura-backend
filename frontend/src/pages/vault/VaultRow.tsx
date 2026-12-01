/**
 * One password in the vault table. The name is the link (it covers the whole row, so the row is
 * clickable); the copy buttons sit above it and work straight from the table.
 */
import { Copy, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { hostOf, SiteLogo } from '@/brand'
import { copyToClipboard } from '@/features/clipboard/copy'
import { HealthChip } from '@/features/vault/HealthChip'
import { paths } from '@/router/paths'
import type { ItemHealth } from '@/vault/health'
import type { DecryptedItem } from '@/vault/vault'
import { IconButton } from '@/ui'

export const ROW_GRID =
  'grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-3.5 md:grid-cols-[40px_1.4fr_1.3fr_110px_84px]'

export function VaultRow({ item, health }: { item: DecryptedItem; health?: ItemHealth }) {
  const d = item.data
  const site = d?.site || 'Untitled'
  return (
    <div
      className={`${ROW_GRID} border-line hover:bg-hover relative -mx-5 border-b px-5 py-[11px] transition-colors md:mx-0 md:px-3 md:py-2.5`}
    >
      <SiteLogo url={d?.url} title={d ? site : '?'} />
      <div className="min-w-0">
        <Link
          to={paths.vaultItem(item.id)}
          className="after:focus-visible:rounded-tile after:focus-visible:outline-brand-bright block truncate text-[14.5px] font-semibold after:absolute after:inset-0 focus-visible:outline-none after:focus-visible:outline-2"
        >
          {d ? site : "Can't read this item"}
        </Link>
        <small className="text-muted block truncate text-[13px]">
          {d ? (hostOf(d.url) ?? 'No website') : 'It may have been saved with another key.'}
        </small>
      </div>
      <div className="text-muted hidden truncate text-[13px] md:block">{d?.username}</div>
      <div className="hidden md:block">
        <HealthChip health={health} />
      </div>
      <div className="relative z-10 flex justify-end gap-0.5">
        {d?.username && (
          <IconButton
            label={`Copy username for ${site}`}
            onClick={() => copyToClipboard(d.username, 'Username', { secret: false })}
          >
            <UserRound />
          </IconButton>
        )}
        {d?.password && (
          <IconButton
            label={`Copy password for ${site}`}
            onClick={() => copyToClipboard(d.password, 'Password')}
          >
            <Copy />
          </IconButton>
        )}
      </div>
    </div>
  )
}
