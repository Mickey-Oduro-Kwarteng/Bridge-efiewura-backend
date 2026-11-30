/**
 * The passkey authenticator the app uses, picked by VITE_PASSKEY. Loaded lazily so a
 * production build with real passkeys never ships the mock.
 */
import { env } from '@/config/env'
import type { PasskeyAuthenticator } from './types'

export * from './types'

let instance: Promise<PasskeyAuthenticator> | null = null

export function getAuthenticator(): Promise<PasskeyAuthenticator> {
  instance ??=
    env.passkey === 'real'
      ? import('./real').then((m) => m.realAuthenticator)
      : import('./mock').then((m) => m.mockAuthenticator)
  return instance
}

/** Tests swap in an authenticator directly. */
export function setAuthenticator(a: PasskeyAuthenticator) {
  instance = Promise.resolve(a)
}
