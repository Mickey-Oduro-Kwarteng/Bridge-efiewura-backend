/**
 * Real passkeys through @simplewebauthn/browser (the same library the backend's tests use).
 *
 * PRF: every ceremony asks the passkey to evaluate the fixed Gatehouse salt. The output is turned
 * into the backup key here and then REMOVED from the response: it must never reach the server.
 *
 * Many authenticators (Windows Hello among them) give no PRF output at registration, only when
 * signing in. In that case we immediately ask the new passkey once more, locally, for its PRF
 * output (a second prompt) so the vault-key backup can still be made before register/verify.
 */
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from '@simplewebauthn/browser'
import type { AuthenticationOptions, RegistrationOptions } from '@/api/types'
import { b64url, randomBytes, type Bytes } from '@/crypto/encoding'
import { passkeyWrapKey, prfSalt } from '@/crypto/gatehouse'
import { PasskeyCancelledError, PasskeyUnavailableError, type PasskeyAuthenticator } from './types'

type PrfResults = { enabled?: boolean; results?: { first?: ArrayBuffer | Uint8Array } }

async function withPrf<T extends { extensions?: object }>(options: T): Promise<T> {
  return {
    ...options,
    extensions: { ...(options.extensions ?? {}), prf: { eval: { first: await prfSalt() } } },
  }
}

const prfOf = (r: { clientExtensionResults?: object }) =>
  (r.clientExtensionResults as { prf?: PrfResults } | undefined)?.prf

/** Removes every extension result (PRF output included) before anything is sent. */
const strip = <T extends { clientExtensionResults: object }>(r: T): T => ({
  ...r,
  clientExtensionResults: {},
})

function translate(e: unknown): Error {
  const name = e instanceof Error ? (e.cause instanceof Error ? e.cause.name : e.name) : ''
  if (name === 'NotAllowedError' || name === 'AbortError') return new PasskeyCancelledError()
  if (e instanceof WebAuthnError && e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
    return new PasskeyUnavailableError('This device is already registered.')
  }
  if (name === 'SecurityError') {
    return new PasskeyUnavailableError(
      'Passkeys only work on https or http://localhost (not 127.0.0.1).',
    )
  }
  return e instanceof Error ? e : new Error(String(e))
}

export const realAuthenticator: PasskeyAuthenticator = {
  kind: 'real',

  isSupported: () => browserSupportsWebAuthn(),

  async register(options: RegistrationOptions) {
    if (!browserSupportsWebAuthn()) throw new PasskeyUnavailableError()
    let reg
    try {
      reg = await startRegistration({ optionsJSON: await withPrf(options) })
    } catch (e) {
      throw translate(e)
    }

    let first = prfOf(reg)?.results?.first
    if (!first && prfOf(reg)?.enabled !== false) {
      // Ask the new passkey for its PRF output. The challenge is local: nothing is sent.
      try {
        const localOptions: AuthenticationOptions = {
          challenge: b64url.encode(randomBytes(32)),
          rpId: options.rp.id,
          allowCredentials: [
            { id: reg.id, type: 'public-key', transports: reg.response.transports },
          ],
          userVerification: 'required',
        }
        const local = await startAuthentication({ optionsJSON: await withPrf(localOptions) })
        first = prfOf(local)?.results?.first
      } catch {
        // Cancelled or unsupported: register without a backup rather than fail sign-up.
      }
    }
    return { response: strip(reg), backupKey: first ? await passkeyWrapKey(first) : null }
  },

  async authenticate(options: AuthenticationOptions, opts = {}) {
    if (!browserSupportsWebAuthn()) throw new PasskeyUnavailableError()
    let resp
    try {
      resp = await startAuthentication({
        optionsJSON: opts.withBackupKey ? await withPrf(options) : options,
      })
    } catch (e) {
      throw translate(e)
    }
    const first = prfOf(resp)?.results?.first
    const backupKey: Bytes | null = first && opts.withBackupKey ? await passkeyWrapKey(first) : null
    return { response: strip(resp), backupKey }
  },
}
