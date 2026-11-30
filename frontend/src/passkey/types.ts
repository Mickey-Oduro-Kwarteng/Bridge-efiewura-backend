import type {
  AuthenticationOptions,
  AuthenticationResponse,
  RegistrationOptions,
  RegistrationResponse,
} from '@/api/types'
import type { Bytes } from '@/crypto/encoding'

export type RegisterResult = {
  /** Safe to send: PRF output already removed. */
  response: RegistrationResponse
  /**
   * The key that wraps this device's backup of the vault key (from the passkey's PRF output).
   * null when the authenticator can't provide one: Face ID recovery then won't work for this device.
   */
  backupKey: Bytes | null
}

export type AuthenticateResult = {
  /** Safe to send: PRF output already removed. */
  response: AuthenticationResponse
  /** Only when asked for (`withBackupKey`), and only if the authenticator supports PRF. */
  backupKey: Bytes | null
}

/** Face ID / Windows Hello / Touch ID / phone via QR. */
export interface PasskeyAuthenticator {
  readonly kind: 'mock' | 'real'
  isSupported(): boolean
  register(options: RegistrationOptions): Promise<RegisterResult>
  authenticate(
    options: AuthenticationOptions,
    opts?: { withBackupKey?: boolean },
  ): Promise<AuthenticateResult>
}

/** The person cancelled the prompt, or it timed out. Not an error worth shouting about. */
export class PasskeyCancelledError extends Error {
  constructor() {
    super('The Face ID check was cancelled or timed out.')
    this.name = 'PasskeyCancelledError'
  }
}

/** The browser or device can't do passkeys, or the passkey can't be used here. */
export class PasskeyUnavailableError extends Error {
  constructor(message = "This browser or device can't use passkeys.") {
    super(message)
    this.name = 'PasskeyUnavailableError'
  }
}
