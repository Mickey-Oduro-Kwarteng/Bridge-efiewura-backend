/**
 * What a vault item holds once decrypted. The server only ever stores `seal(vaultKey, JSON)`,
 * so fields can be added here without any backend change. Keep `site, url, username, password,
 * notes`: they're the agreed core (backend README), and the demo/test tools write them.
 */
import { openText, seal, type VaultKey } from './gatehouse'

export type VaultItemData = {
  site: string
  url: string
  username: string
  password: string
  notes: string
}

export const emptyItem = (): VaultItemData => ({
  site: '',
  url: '',
  username: '',
  password: '',
  notes: '',
})

export const encryptItem = (vaultKey: VaultKey, data: VaultItemData) =>
  seal(vaultKey, JSON.stringify(data))

/** Decrypts and normalises an item; missing fields (older items) become empty strings. */
export async function decryptItem(vaultKey: VaultKey, envelope: string): Promise<VaultItemData> {
  const raw = JSON.parse(await openText(vaultKey, envelope)) as Partial<VaultItemData>
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  return {
    site: str(raw.site),
    url: str(raw.url),
    username: str(raw.username),
    password: str(raw.password),
    notes: str(raw.notes),
  }
}

/** Search runs here: the server can't read anything to search (US-14). */
export function matchesSearch(item: VaultItemData, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return [item.site, item.url, item.username, item.notes].some((f) => f.toLowerCase().includes(q))
}
