/**
 * Sign-up (US-01 to US-03):
 *
 *   await startSignup(name, email)               // emails a link (same answer whether or not it's sent)
 *   const info = await checkSignupLink(token)    // /signup/confirm?token=...  -> email, name
 *   await createAccount(token, info, password)   // vault key made here; signed in, vault open
 *
 * The confirm link proved the mailbox and the password was just set: the same two factors as
 * sign-in, so there is no code step. Password rules (lib/master-password) are checked by the
 * page before createAccount.
 */
import { api } from '@/api/endpoints'
import type { SignupVerify } from '@/api/types'
import { wipe } from '@/crypto/encoding'
import { companyWrap, newVaultKey, passwordSetup } from '@/crypto/gatehouse'
import { loadConfig, markUnlocked } from '@/session/session'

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
  try {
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
    markUnlocked(res.user, vaultKey)
  } catch (e) {
    wipe(vaultKey)
    throw e
  }
}
