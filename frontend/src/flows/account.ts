/** Account actions that involve the master password or sessions. */
import { api } from '@/api/endpoints'
import { companyWrap, passwordMaterial, passwordSetup } from '@/crypto/gatehouse'
import { wipe } from '@/crypto/encoding'
import { loadConfig, requireVaultKey, sessionStore } from '@/session/session'
import { withStepUp } from './step-up'

/**
 * US-20: change the master password. The vault key itself doesn't change, so items, device
 * backups and the company copy stay valid. Needs Face ID in the last 5 minutes (asked for
 * automatically). Every other session ends. Adds the company recovery copy if it was missing.
 */
export async function changeMasterPassword(current: string, next: string) {
  const vaultKey = requireVaultKey()
  const email = sessionStore.get().user?.email
  if (!email) throw new Error('Not signed in.')
  const [config, account, pre] = await Promise.all([
    loadConfig(),
    api.account.me(),
    api.auth.prelogin(email),
  ])

  const currentMaterial = await passwordMaterial(current, pre.kdfParams, pre.salt)
  wipe(currentMaterial.wrapKey)
  const { material, ...setup } = await passwordSetup(next, config.kdfDefaults, vaultKey)
  wipe(material.wrapKey)
  const wrappedKeyCompany =
    account.needsCompanyCopy && config.recoveryPublicKey
      ? await companyWrap(config.recoveryPublicKey, vaultKey)
      : undefined

  return withStepUp(() =>
    api.account.changePassword({
      ...setup,
      currentAuthProof: currentMaterial.authProof,
      wrappedKeyCompany,
    }),
  )
}

export const listSessions = () => api.account.sessions()
export const endSession = (id: string) => api.account.endSession(id)
export const myActivity = (page = 1, pageSize = 50) => api.account.activity(page, pageSize)
export const myAccount = () => api.account.me()
