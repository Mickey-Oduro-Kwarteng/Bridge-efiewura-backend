/** Fills one sample account's vault: the sample items, and a couple already in the trash. */
import type { VaultKey } from '@/crypto/gatehouse'
import { encryptItem } from '@/crypto/vault-item'
import { uuid, type MockDb, type MUser } from './db'
import { SAMPLE_ITEMS, TRASHED_ITEMS } from './seed-data'

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

export async function seedVault(db: MockDb, user: MUser, vaultKey: VaultKey) {
  for (const [i, data] of SAMPLE_ITEMS.entries()) {
    user.vaultRevision += 1
    db.items.push({
      id: uuid(),
      userId: user.id,
      encryptedData: await encryptItem(vaultKey, data),
      revision: user.vaultRevision,
      deletedAt: null,
      purgedAt: null,
      createdAt: daysAgo(60 - i * 7),
      updatedAt: daysAgo(30 - i * 5),
    })
  }
  for (const [data, deletedDaysAgo] of TRASHED_ITEMS) {
    user.vaultRevision += 1
    db.items.push({
      id: uuid(),
      userId: user.id,
      encryptedData: await encryptItem(vaultKey, data),
      revision: user.vaultRevision,
      deletedAt: daysAgo(deletedDaysAgo),
      purgedAt: null,
      createdAt: daysAgo(80),
      updatedAt: daysAgo(deletedDaysAgo),
    })
  }
}
