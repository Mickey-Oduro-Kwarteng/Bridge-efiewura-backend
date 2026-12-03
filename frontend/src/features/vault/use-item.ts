import { useVault } from '@/session/hooks'
import type { DecryptedItem } from '@/vault/vault'

export type ItemLookup =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'missing' }
  | { state: 'ready'; item: DecryptedItem }

/** One vault item by id, waiting for the vault to open. "missing" if it isn't (or no longer) there. */
export function useItem(id: string | undefined): ItemLookup {
  const vault = useVault()
  if (vault.status === 'error') return { state: 'error' }
  if (vault.status !== 'ready') return { state: 'loading' }
  const item = vault.items.find((i) => i.id === id)
  return item ? { state: 'ready', item } : { state: 'missing' }
}
