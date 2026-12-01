/** Face ID devices: register (sign-up, recovery, add another), rename, remove. */
import { api } from '@/api/endpoints'
import type { Passkey } from '@/api/types'
import { randomBytes } from '@/crypto/encoding'
import { seal, type VaultKey } from '@/crypto/gatehouse'
import { getAuthenticator } from '@/passkey'
import { withStepUp } from './step-up'

export type RegisteredDevice = {
  passkey: Passkey
  /**
   * false when the authenticator couldn't provide a PRF key: the device works for sign-in, but
   * Face ID recovery (forgot password) won't work with it. The UI should say so.
   */
  hasRecoveryBackup: boolean
}

/** A sensible default name from the browser, e.g. "Chrome on Windows". */
export function suggestDeviceName(): string {
  if (typeof navigator === 'undefined') return 'This device'
  const ua = navigator.userAgent
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad/.test(ua)
      ? 'iPhone'
      : /Mac/.test(ua)
        ? 'Mac'
        : /Android/.test(ua)
          ? 'Android'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'this device'
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser'
  return `${browser} on ${os}`
}

/**
 * Registers this device's passkey with a backup of the vault key (SR-10).
 * Works for an enrol session (sign-up, recovery: the session becomes full) and for a full
 * session adding another device (needs step-up, handled here).
 */
export async function registerDevice(
  deviceName: string,
  vaultKey: VaultKey,
  { preferPhone = false }: { preferPhone?: boolean } = {},
): Promise<RegisteredDevice> {
  return withStepUp(async () => {
    const options = await api.passkeys.registerOptions(deviceName)
    if (preferPhone) options.hints = ['hybrid'] // the browser offers its phone (QR) option first
    const authenticator = await getAuthenticator()
    const { response, backupKey } = await authenticator.register(options)
    // The server requires a backup. Without a PRF key we seal it with a throwaway key: nobody
    // (us included) can ever open it, which is exactly "no Face ID recovery on this device".
    const wrappedKeyPasskey = await seal(backupKey ?? randomBytes(32), vaultKey)
    const { passkey } = await api.passkeys.registerVerify({
      response,
      deviceName,
      wrappedKeyPasskey,
    })
    return { passkey, hasRecoveryBackup: backupKey !== null }
  })
}

export const listDevices = () => api.passkeys.list()

export const renameDevice = (id: string, deviceName: string) =>
  api.passkeys.rename(id, deviceName.trim())

/** Needs Face ID in the last 5 minutes (asked for automatically). Never the last device (LAST_DEVICE). */
export const removeDevice = (id: string) => withStepUp(() => api.passkeys.remove(id))
