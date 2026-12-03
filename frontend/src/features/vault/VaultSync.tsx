/**
 * Mounted once in the app shell: opens the vault after unlocking, then picks up changes made on
 * other devices when the tab regains focus and once a minute (cheap: only what changed).
 */
import { useEffect } from 'react'
import { useSession, useVault } from '@/session/hooks'
import { loadVault, syncVault, vaultStore } from '@/vault/vault'
import { refreshPendingRecoveries } from '@/features/admin/pending-recoveries'
import { refreshTrashCount } from './trash-count'

const SYNC_EVERY_MS = 60_000

export function VaultSync() {
  const { status } = useSession()
  const vault = useVault()

  useEffect(() => {
    if (status === 'unlocked' && vault.status === 'idle') {
      loadVault().catch(() => undefined)
      void refreshTrashCount()
      void refreshPendingRecoveries() // admins only
    }
  }, [status, vault.status])

  useEffect(() => {
    if (status !== 'unlocked') return
    const sync = () => {
      if (vaultStore.get().status === 'ready') syncVault().catch(() => undefined)
    }
    window.addEventListener('focus', sync)
    const timer = setInterval(sync, SYNC_EVERY_MS)
    return () => {
      window.removeEventListener('focus', sync)
      clearInterval(timer)
    }
  }, [status])

  return null
}
