/** Face ID devices: register (sign-up, recovery, add another), rename, remove. */
import { api } from '@/api/endpoints'
import type { Passkey, RegistrationOptions } from '@/api/types'
import { randomBytes } from '@/crypto/encoding'
import { seal, type VaultKey } from '@/crypto/gatehouse'
import { describeUserAgent } from '@/lib/user-agent'
import { getAuthenticator } from '@/passkey'
import { requireVaultKey } from '@/session/session'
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
  const { browser, os } = describeUserAgent(navigator.userAgent)
  return `${browser} on ${os || 'this device'}`
}

/** Which kind of authenticator the browser should offer first. */
export type DeviceKind = 'phone' | 'security-key' | 'this-device'

type Hint = NonNullable<RegistrationOptions['hints']>[number]

const HINTS: Record<DeviceKind, Hint> = {
  phone: 'hybrid',
  'security-key': 'security-key',
  'this-device': 'client-device',
}

/**
 * Registers this device's passkey with a backup of the vault key (SR-10).
 * Works for an enrol session (sign-up, recovery: the session becomes full) and for a full
 * session adding another device (needs step-up, handled here).
 */
export async function registerDevice(
  deviceName: string,
  vaultKey: VaultKey,
  { preferPhone = false, kind }: { preferPhone?: boolean; kind?: DeviceKind } = {},
): Promise<RegisteredDevice> {
  return withStepUp(async () => {
    const options = await api.passkeys.registerOptions(deviceName)
    // The browser offers that kind first (e.g. the phone QR code).
    if (kind) options.hints = [HINTS[kind]]
    else if (preferPhone) options.hints = ['hybrid']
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

/** Adds another device while signed in (asks for a fresh Face ID check first). */
export const addDevice = (deviceName: string, kind: DeviceKind) =>
  registerDevice(deviceName.trim(), requireVaultKey(), { kind })

export const listDevices = () => api.passkeys.list()

export const renameDevice = (id: string, deviceName: string) =>
  api.passkeys.rename(id, deviceName.trim())

/** Needs Face ID in the last 5 minutes (asked for automatically). Never the last device (LAST_DEVICE). */
export const removeDevice = (id: string) => withStepUp(() => api.passkeys.remove(id))
