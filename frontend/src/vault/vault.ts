/**
 * The open vault: items decrypted in memory, kept in step with the server by revision.
 *
 * - `loadVault()` after unlocking; `syncVault()` to pick up changes from other devices
 *   (GET /vault/items?since=<revision> returns only what changed, deletions included).
 * - Saving an item that changed elsewhere first throws `VaultConflictError` with both versions,
 *   so the UI can ask which to keep. `overwrite` saves "mine" over the latest.
 * - Everything is cleared when the vault locks or the person signs out.
 */
import { api } from '@/api/endpoints'
import { isApiError, type ApiError } from '@/api/errors'
import type { TrashItem, VaultItem } from '@/api/types'
import { decryptItem, encryptItem, matchesSearch, type VaultItemData } from '@/crypto/vault-item'
import { createStore } from '@/lib/store'
import { requireVaultKey, sessionStore } from '@/session/session'

export type DecryptedItem = {
  id: string
  revision: number
  createdAt: string
  updatedAt: string
  /** null when the item can't be decrypted (damaged, or made with another key). */
  data: VaultItemData | null
}

export type TrashedItem = {
  id: string
  revision: number
  deletedAt: string
  /** Deleted for good after this date. */
  purgeAfter: string
  data: VaultItemData | null
}

export type VaultState = {
  status: 'idle' | 'loading' | 'ready' | 'error'
  items: DecryptedItem[]
  /** The vault revision we're in step with. */
  revision: number
  error: ApiError | Error | null
}

const initial: VaultState = { status: 'idle', items: [], revision: 0, error: null }
export const vaultStore = createStore<VaultState>(initial)

export class VaultConflictError extends Error {
  readonly itemId: string
  readonly mine: VaultItemData
  /** The version saved elsewhere (null data if it was deleted there). */
  readonly latest: DecryptedItem
  constructor(itemId: string, mine: VaultItemData, latest: DecryptedItem) {
    super('This item was changed on another device.')
    this.name = 'VaultConflictError'
    this.itemId = itemId
    this.mine = mine
    this.latest = latest
  }
}

async function decrypt(item: VaultItem): Promise<DecryptedItem> {
  let data: VaultItemData | null = null
  if (item.encryptedData) {
    try {
      data = await decryptItem(requireVaultKey(), item.encryptedData)
    } catch {
      data = null
    }
  }
  return {
    id: item.id,
    revision: item.revision,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    data,
  }
}

const sortItems = (items: DecryptedItem[]) =>
  [...items].sort((a, b) =>
    (a.data?.site ?? '').localeCompare(b.data?.site ?? '', undefined, { sensitivity: 'base' }),
  )

function upsert(item: DecryptedItem) {
  vaultStore.set((s) => ({ items: sortItems([...s.items.filter((i) => i.id !== item.id), item]) }))
}

function removeLocal(id: string) {
  vaultStore.set((s) => ({ items: s.items.filter((i) => i.id !== id) }))
}

export async function loadVault(): Promise<void> {
  vaultStore.set({ status: 'loading', error: null })
  try {
    const res = await api.vault.list()
    const items = await Promise.all(res.items.map(decrypt))
    vaultStore.set({ status: 'ready', items: sortItems(items), revision: res.revision })
  } catch (e) {
    vaultStore.set({ status: 'error', error: e as Error })
    throw e
  }
}

/** Applies changes made elsewhere since our revision. Cheap: call on focus or every minute. */
export async function syncVault(): Promise<void> {
  const { status, revision } = vaultStore.get()
  if (status !== 'ready') return loadVault()
  const res = await api.vault.list(revision)
  for (const item of res.items) {
    if (item.deleted) removeLocal(item.id)
    else upsert(await decrypt(item))
  }
  vaultStore.set({ revision: Math.max(vaultStore.get().revision, res.revision) })
}

const noteRevision = (revision: number) =>
  vaultStore.set((s) => ({ revision: Math.max(s.revision, revision) }))

export async function addItem(data: VaultItemData): Promise<DecryptedItem> {
  const created = await api.vault.create(await encryptItem(requireVaultKey(), data))
  const item: DecryptedItem = {
    id: created.id,
    revision: created.revision,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
    data,
  }
  upsert(item)
  noteRevision(created.revision)
  return item
}

/** Saves changes. Throws VaultConflictError if someone saved the item elsewhere first. */
export async function updateItem(
  id: string,
  data: VaultItemData,
  baseRevision?: number,
): Promise<DecryptedItem> {
  const revision = baseRevision ?? vaultStore.get().items.find((i) => i.id === id)?.revision
  if (revision === undefined) throw new Error('Item not found.')
  try {
    const saved = await api.vault.update(id, {
      encryptedData: await encryptItem(requireVaultKey(), data),
      revision,
    })
    const item: DecryptedItem = {
      id,
      revision: saved.revision,
      createdAt: saved.createdAt,
      updatedAt: saved.updatedAt,
      data,
    }
    upsert(item)
    noteRevision(saved.revision)
    return item
  } catch (e) {
    if (isApiError(e, 'VAULT_CONFLICT') && e.data.current) {
      const latest = await decrypt(e.data.current as VaultItem)
      upsert(latest)
      throw new VaultConflictError(id, data, latest)
    }
    if (isApiError(e, 'NOT_FOUND')) removeLocal(id) // deleted on another device
    throw e
  }
}

/** Resolves a conflict by saving my version over the latest one. */
export const overwrite = (conflict: VaultConflictError) =>
  updateItem(conflict.itemId, conflict.mine, conflict.latest.revision)

/** Moves to the trash (restorable for 30 days). Returns when it will be deleted for good. */
export async function trashItem(id: string): Promise<{ purgeAfter: string }> {
  const res = await api.vault.remove(id)
  removeLocal(id)
  noteRevision(res.revision)
  return { purgeAfter: res.purgeAfter }
}

export async function listTrash(): Promise<TrashedItem[]> {
  const rows: TrashItem[] = await api.vault.trash()
  return Promise.all(
    rows.map(async (t) => {
      const data = await decryptItem(requireVaultKey(), t.encryptedData).catch(() => null)
      return {
        id: t.id,
        revision: t.revision,
        deletedAt: t.deletedAt,
        purgeAfter: t.purgeAfter,
        data,
      }
    }),
  )
}

export async function restoreItem(id: string): Promise<DecryptedItem> {
  const restored = await api.vault.restore(id)
  const item = await decrypt(restored)
  upsert(item)
  noteRevision(restored.revision)
  return item
}

export async function deleteForever(id: string): Promise<void> {
  const res = await api.vault.purge(id)
  noteRevision(res.revision)
}

/** Search runs in the browser (the server can't read the items). */
export function searchItems(items: DecryptedItem[], query: string): DecryptedItem[] {
  return items.filter((i) => i.data && matchesSearch(i.data, query))
}

// Forget everything the moment the vault closes.
sessionStore.subscribe(() => {
  if (sessionStore.get().status !== 'unlocked' && vaultStore.get().status !== 'idle')
    vaultStore.set(initial)
})
