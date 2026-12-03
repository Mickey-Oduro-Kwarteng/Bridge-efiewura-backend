/** Which fields differ between two versions of an item, in words ("Password, notes"). */
import type { VaultItemData } from '@/crypto/vault-item'

const LABELS: Record<keyof VaultItemData, string> = {
  site: 'Name',
  url: 'Website',
  username: 'Username',
  password: 'Password',
  notes: 'Notes',
}

const ORDER: (keyof VaultItemData)[] = ['site', 'url', 'username', 'password', 'notes']

export function changedFields(before: VaultItemData | null, after: VaultItemData | null): string[] {
  if (!before || !after) return []
  return ORDER.filter((k) => before[k] !== after[k]).map((k) => LABELS[k])
}

/** ["Password", "Notes"] -> "Password, notes"; [] -> "Nothing". */
export function describeFields(fields: string[]): string {
  if (!fields.length) return 'Nothing'
  return fields.map((f, i) => (i === 0 ? f : f.toLowerCase())).join(', ')
}
