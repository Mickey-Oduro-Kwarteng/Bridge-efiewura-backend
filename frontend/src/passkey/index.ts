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
    // Written out (not env.passkey) so a real-passkey build drops the mock.
    import.meta.env.VITE_PASSKEY === 'real'
      ? import('./real').then((m) => m.realAuthenticator)
      : import('./mock').then((m) => m.mockAuthenticator)
  return instance
}

/**
 * Can this browser do passkeys at all? (Very old browsers and some in-app browsers can't.)
 * The mock always can. Synchronous, so the router can check it before showing a page.
 */
export function passkeysSupported(): boolean {
  if (env.passkey === 'mock') return true
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function'
}

/** Tests swap in an authenticator directly. */
export function setAuthenticator(a: PasskeyAuthenticator) {
  instance = Promise.resolve(a)
}
