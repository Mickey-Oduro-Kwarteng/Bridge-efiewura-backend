/**
 * Two-step sign-in (SR-02): the password alone opens nothing.
 *
 *   const step = await signInPassword(email, password)   // prelogin, password -> partial session, code emailed
 *   await step.submitCode('042917')                       // the emailed code -> full session, vault unlocked
 *
 * The UI shows step 2 separately ("Check your email"). The key derived from the password waits in
 * `step` (memory only) between the two, so a reload in between means starting again.
 */
import { api } from '@/api/endpoints'
import type { OtpSent } from '@/api/types'
import { open, passwordMaterial } from '@/crypto/gatehouse'
import { wipe } from '@/crypto/encoding'
import { markUnlocked, sessionStore } from '@/session/session'

export type CodeStep = {
  email: string
  /** Where the code went (partly hidden), how long it works, and when another can be asked for. */
  sent: OtpSent
  /** When `sent` was received (ms), to count down the resend wait. */
  sentAt: number
  /** The emailed code: finishes sign-in and opens the vault. Wrong codes can be retried. */
  submitCode(code: string): Promise<void>
  /** Emails a new code (the old one stops working). Updates `sent` and `sentAt`. */
  resend(): Promise<OtpSent>
  /** Give up (e.g. "Not you?"): forgets the key and ends the partial session. */
  cancel(): Promise<void>
}

export async function signInPassword(emailInput: string, password: string): Promise<CodeStep> {
  const email = emailInput.trim().toLowerCase()
  // Re-opening a locked vault: drop the old session rather than leave it behind.
  if (sessionStore.get().status === 'locked') await api.auth.logout().catch(() => undefined)

  const pre = await api.auth.prelogin(email)
  const material = await passwordMaterial(password, pre.kdfParams, pre.salt)
  let ok
  try {
    ok = await api.auth.password({ email, authProof: material.authProof })
  } catch (e) {
    wipe(material.wrapKey)
    throw e
  }

  let done = false
  const step: CodeStep = {
    email,
    sent: {
      sentTo: ok.sentTo,
      expiresInMinutes: ok.expiresInMinutes,
      resendAfterSeconds: ok.resendAfterSeconds,
    },
    sentAt: Date.now(),
    async submitCode(code: string) {
      if (done) throw new Error('Already signed in.')
      const result = await api.auth.code(code.trim())
      const vaultKey = await open(material.wrapKey, result.vault.wrappedKeyPw)
      done = true
      wipe(material.wrapKey)
      markUnlocked(result.user, vaultKey)
    },
    async resend() {
      const sent = await api.auth.resendCode()
      step.sent = sent
      step.sentAt = Date.now()
      return sent
    },
    async cancel() {
      wipe(material.wrapKey)
      await api.auth.logout().catch(() => undefined)
    },
  }
  return step
}
