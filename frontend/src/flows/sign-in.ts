/**
 * Two-step sign-in (SR-02): the password alone opens nothing.
 *
 *   const step = await signInPassword(email, password)   // POST prelogin, password -> partial session
 *   await step.completeWithPasskey()                      // Face ID -> full session, vault unlocked
 *
 * The UI shows step 2 separately ("Now confirm with Face ID"). The derived key waits in `step`
 * (memory only) between the two.
 */
import { api } from '@/api/endpoints'
import { open, passwordMaterial } from '@/crypto/gatehouse'
import { wipe } from '@/crypto/encoding'
import { getAuthenticator } from '@/passkey'
import { markUnlocked, sessionStore } from '@/session/session'

export type PasswordStep = {
  email: string
  /**
   * Face ID: finishes sign-in and opens the vault. Can be retried if cancelled.
   * `preferPhone` asks the browser for its "use a phone" (QR) option first.
   */
  completeWithPasskey(opts?: { preferPhone?: boolean }): Promise<void>
  /** Give up (e.g. "Use a different account"): forgets the key and ends the partial session. */
  cancel(): Promise<void>
}

export async function signInPassword(emailInput: string, password: string): Promise<PasswordStep> {
  const email = emailInput.trim().toLowerCase()
  // Re-opening a locked vault: drop the old session rather than leave it behind.
  if (sessionStore.get().status === 'locked') await api.auth.logout().catch(() => undefined)

  const pre = await api.auth.prelogin(email)
  const material = await passwordMaterial(password, pre.kdfParams, pre.salt)
  try {
    await api.auth.password({ email, authProof: material.authProof })
  } catch (e) {
    wipe(material.wrapKey)
    throw e
  }

  let done = false
  return {
    email,
    async completeWithPasskey({ preferPhone = false } = {}) {
      if (done) throw new Error('Already signed in.')
      const options = await api.auth.passkeyOptions()
      if (preferPhone) options.hints = ['hybrid']
      const authenticator = await getAuthenticator()
      const { response } = await authenticator.authenticate(options)
      const result = await api.auth.passkey(response)
      const vaultKey = await open(material.wrapKey, result.vault.wrappedKeyPw)
      done = true
      wipe(material.wrapKey)
      markUnlocked(result.user, vaultKey)
    },
    async cancel() {
      wipe(material.wrapKey)
      await api.auth.logout().catch(() => undefined)
    },
  }
}
