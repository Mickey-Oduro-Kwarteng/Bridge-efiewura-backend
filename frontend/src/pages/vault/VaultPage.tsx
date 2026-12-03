/**
 * /vault: the tiles bar, then every password. Tapping one opens its own page.
 * Search and "Needs attention" both run here in the browser.
 */
import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { Link } from 'react-router'
import { useVaultHealth } from '@/features/vault/use-health'
import { PageHeader } from '@/layouts'
import { paths } from '@/router/paths'
import { useVault } from '@/session/hooks'
import { needsAttention } from '@/vault/health'
import { loadVault, searchItems } from '@/vault/vault'
import { buttonClass, ErrorState, LoadingState } from '@/ui'
import { EmptyVault } from './EmptyVault'
import { TilesBar } from './tiles/TilesBar'
import { VaultTable } from './VaultTable'
import { VaultToolbar, type VaultFilter } from './VaultToolbar'

export default function VaultPage() {
  const vault = useVault()
  const { byId, summary } = useVaultHealth()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<VaultFilter>('all')

  const shown = useMemo(() => {
    const base =
      filter === 'attention'
        ? vault.items.filter((i) => needsAttention(byId.get(i.id)))
        : vault.items
    return query.trim() ? searchItems(base, query) : base
  }, [vault.items, byId, filter, query])

  const header = (
    <PageHeader
      title="Vault"
      actions={
        <Link to={paths.vaultAdd} className={buttonClass({}, 'max-md:hidden')}>
          <Plus />
          Add password
        </Link>
      }
    />
  )

  if (vault.status === 'error') {
    return (
      <>
        {header}
        <ErrorState
          title="Couldn't open your vault"
          onRetry={() => loadVault().catch(() => undefined)}
        />
      </>
    )
  }
  if (vault.status !== 'ready') {
    return (
      <>
        {header}
        <LoadingState label="Opening your vault…" />
      </>
    )
  }
  if (!vault.items.length) {
    return (
      <>
        {header}
        <EmptyVault />
      </>
    )
  }

  const emptyText = query.trim()
    ? `Nothing matches “${query.trim()}”.`
    : 'Nothing needs attention. Every password is strong and used once.'

  return (
    <>
      {header}
      <div className="md:border-line px-5 pb-10 md:border-t md:px-8 md:pt-[22px]">
        <TilesBar
          count={vault.items.length}
          summary={summary}
          onReview={() => {
            setFilter('attention')
            setQuery('')
          }}
        />
        <VaultToolbar
          query={query}
          onQuery={setQuery}
          filter={filter}
          onFilter={setFilter}
          counts={{ all: vault.items.length, attention: summary.attention }}
        />
        <VaultTable items={shown} health={byId} emptyText={emptyText} />
      </div>
    </>
  )
}
