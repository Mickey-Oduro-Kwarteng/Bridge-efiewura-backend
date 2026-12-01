import { useMemo } from 'react'
import { useVault } from '@/session/hooks'
import { summarise, vaultHealth } from '@/vault/health'

/** Every item's health, and the totals, recomputed only when the items change. */
export function useVaultHealth() {
  const { items } = useVault()
  return useMemo(() => {
    const byId = vaultHealth(items)
    return { byId, summary: summarise(byId) }
  }, [items])
}
