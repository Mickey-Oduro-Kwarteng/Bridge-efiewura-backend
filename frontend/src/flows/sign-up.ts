/**
 * Sign-up (US-01 to US-04):
 *
 *   await startSignup(name, email)               // emails a link (same answer whether or not it's sent)
 *   const info = await checkSignupLink(token)    // /signup/confirm?token=...  -> email, name
 *   await createAccount(token, info, password)   // vault key made here; enrol session
 *   await finishSignup(deviceName)               // Face ID registered -> full session, vault unlocked
 *
 * Password rules (lib/master-password) are checked by the page before createAccount.
 */
import { api } from '@/api/endpoints'
import type { SignupVerify, UserBrief } from '@/api/types'
import { wipe } from '@/crypto/encoding'
import { companyWrap, newVaultKey, passwordSetup } from '@/crypto/gatehouse'
import { loadConfig, markEnrolling, markUnlocked, requireVaultKey } from '@/session/session'
import { registerDevice, type RegisteredDevice } from './devices'

export const startSignup = (name: string, email: string) =>
  api.signup.start({ name: name.trim(), email: email.trim().toLowerCase() })

export const checkSignupLink = (token: string) => api.signup.verify(token)

export async function createAccount(
  token: string,
  info: SignupVerify,
  password: string,
): Promise<void> {
  const config = await loadConfig()
  const vaultKey = newVaultKey()
  const { material, ...setup } = await passwordSetup(
    password,
    info.kdfParams ?? config.kdfDefaults,
    vaultKey,
  )
  wipe(material.wrapKey)
  const wrappedKeyCompany = config.recoveryPublicKey
    ? await companyWrap(config.recoveryPublicKey, vaultKey)
    : undefined
  const res = await api.signup.complete({ token, ...setup, wrappedKeyCompany })
  const user: UserBrief | null = res.user ? { ...res.user, role: 'staff' } : null
  markEnrolling(user, vaultKey)
}

/** Registers Face ID on this device. After this the account works and the vault is open. */
export async function finishSignup(
  deviceName: string,
  opts: { preferPhone?: boolean } = {},
): Promise<RegisteredDevice> {
  const vaultKey = requireVaultKey()
  const device = await registerDevice(deviceName, vaultKey, opts)
  const { user } = await api.auth.session()
  markUnlocked(user, vaultKey)
  return device
}
