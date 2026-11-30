import { useSyncExternalStore } from 'react'
import { vaultStore } from '@/vault/vault'
import { sessionStore } from './session'

export const useSession = () => useSyncExternalStore(sessionStore.subscribe, sessionStore.get)

export const useVault = () => useSyncExternalStore(vaultStore.subscribe, vaultStore.get)
