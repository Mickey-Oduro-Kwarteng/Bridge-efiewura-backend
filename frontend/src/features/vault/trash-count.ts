/**
 * How many passwords are in the trash, for the sidebar. Counted from the trash list without
 * decrypting anything; refreshed when the vault opens and after trash / restore / delete.
 */
import { useSyncExternalStore } from 'react'
import { api } from '@/api/endpoints'
import { createStore } from '@/lib/store'
import { sessionStore } from '@/session/session'

const store = createStore<{ count: number | null }>({ count: null })

export const setTrashCount = (count: number) => store.set({ count })

export async function refreshTrashCount(): Promise<void> {
  try {
    setTrashCount((await api.vault.trash()).length)
  } catch {
    /* the count is a nicety: leave it as it was */
  }
}

export const useTrashCount = () => useSyncExternalStore(store.subscribe, store.get).count

// Forgotten with everything else when the vault closes.
sessionStore.subscribe(() => {
  if (sessionStore.get().status !== 'unlocked' && store.get().count !== null)
    store.set({ count: null })
})
