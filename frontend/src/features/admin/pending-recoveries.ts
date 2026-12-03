/**
 * Full recoveries waiting for an admin: the sidebar badge, the band on Staff & access, and
 * "Recovery pending" on a person's row. Refreshed when an admin opens the shell and after
 * every approve / reject.
 */
import { useSyncExternalStore } from 'react'
import type { AdminRecovery } from '@/api/types'
import { listRecoveries } from '@/flows/admin'
import { createStore } from '@/lib/store'
import { sessionStore } from '@/session/session'

const store = createStore<{ items: AdminRecovery[] | null }>({ items: null })

export async function refreshPendingRecoveries(): Promise<void> {
  if (sessionStore.get().user?.role !== 'admin') return
  try {
    store.set({ items: await listRecoveries('pending_approval') })
  } catch {
    /* keep what we had */
  }
}

export const usePendingRecoveries = () => useSyncExternalStore(store.subscribe, store.get).items

sessionStore.subscribe(() => {
  if (sessionStore.get().status !== 'unlocked' && store.get().items !== null)
    store.set({ items: null })
})
