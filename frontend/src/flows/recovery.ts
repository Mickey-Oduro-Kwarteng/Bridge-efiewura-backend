/**
 * The three ways back in (backend README, "Recovery"):
 *
 * 1. Forgot password, have a device (Face ID recovery, US-22):
 *      const r = await verifyWithFaceId()          // Face ID opens this device's backup of the vault key
 *      await r.setNewPassword(password)            // every session ends; then sign in normally
 *
 * 2. Lost a device, know the password (US-23):
 *      await startDeviceRecovery(email)            // emails a link to /recover/device?token=
 *      await verifyDeviceRecovery(token, email, password)   // enrol session, vault key in memory
 *      await finishDeviceRecovery(deviceName)      // registers this device -> signed in
 *
 * 3. Lost both (full recovery, US-24): an admin approves; this browser keeps a one-off key meanwhile.
 *      await startFullRecovery(email)              // emails a link to /recover/full?token=
 *      await submitFullRecovery(token)             // makes the one-off key pair, request waits
 *      await checkFullRecovery()                   // poll: 'pending_approval' | 'approved' | 'rejected' | ...
 *      await completeFullRecovery(password)        // after approval: new password, enrol session
 *      await finishDeviceRecovery(deviceName)      // registers this device -> signed in
 */
import { api } from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import type { FullRecoveryStatus, KdfParams } from '@/api/types'
import { wipe } from '@/crypto/encoding'
import {
  newRecoveryKeyPair,
  open,
  openRewrappedKey,
  passwordMaterial,
  passwordSetup,
  type VaultKey,
} from '@/crypto/gatehouse'
import { secureStore } from '@/lib/secure-store'
import { getAuthenticator, PasskeyUnavailableError } from '@/passkey'
import { markEnrolling, markSignedOut, requireVaultKey } from '@/session/session'
import { finishSignup } from './sign-up'
import type { RegisteredDevice } from './devices'

// ---------- 1. Face ID recovery ----------

export type FaceIdRecovery = {
  email: string
  expiresInMinutes: number
  /** Sets the new master password. All sessions end: sign in with it afterwards. */
  setNewPassword(password: string): Promise<void>
}

export async function verifyWithFaceId(): Promise<FaceIdRecovery> {
  const options = await api.recovery.passkeyOptions()
  const authenticator = await getAuthenticator()
  const { response, backupKey } = await authenticator.authenticate(options, { withBackupKey: true })
  // Check before asking the server, so a recovery token isn't spent on a device that can't open it.
  if (!backupKey) {
    throw new PasskeyUnavailableError(
      "This device can't open your vault backup. Use another device, or recover with your email instead.",
    )
  }
  const verified = await api.recovery.passkeyVerify(response)
  let vaultKey: VaultKey
  try {
    vaultKey = await open(backupKey, verified.wrappedKeyPasskey)
  } catch {
    throw new PasskeyUnavailableError(
      "This device's backup of your vault can't be opened. Use another device, or recover with your email instead.",
    )
  } finally {
    wipe(backupKey)
  }
  return {
    email: verified.email,
    expiresInMinutes: verified.expiresInMinutes,
    async setNewPassword(password: string) {
      const { material, ...setup } = await passwordSetup(password, verified.kdfParams, vaultKey)
      wipe(material.wrapKey)
      await api.recovery.complete({ recoveryToken: verified.recoveryToken, ...setup })
      wipe(vaultKey)
      markSignedOut('password-changed')
    },
  }
}

// ---------- 2. lost device ----------

export const startDeviceRecovery = (email: string) =>
  api.recovery.deviceStart(email.trim().toLowerCase())

/** The link's token, plus email and master password (the link doesn't say who it's for). */
export async function verifyDeviceRecovery(
  token: string,
  emailInput: string,
  password: string,
): Promise<void> {
  const email = emailInput.trim().toLowerCase()
  const pre = await api.auth.prelogin(email)
  const material = await passwordMaterial(password, pre.kdfParams, pre.salt)
  try {
    const res = await api.recovery.deviceVerify({ token, authProof: material.authProof })
    if (!res.vault) throw new Error('The server did not return the vault.')
    const vaultKey = await open(material.wrapKey, res.vault.wrappedKeyPw)
    markEnrolling(null, vaultKey)
  } finally {
    wipe(material.wrapKey)
  }
}

/** Registers this device after device or full recovery. Then the person is signed in. */
export const finishDeviceRecovery = (
  deviceName: string,
  opts: { preferPhone?: boolean } = {},
): Promise<RegisteredDevice> => finishSignup(deviceName, opts)

// ---------- 3. full recovery ----------

const PENDING_KEY = 'pending-full-recovery'

type PendingFullRecovery = {
  requestId: string
  recoveryToken: string
  expiresAt: string
  privateKey: CryptoKey
  createdAt: string
}

export const startFullRecovery = (email: string) =>
  api.recovery.fullStart(email.trim().toLowerCase())

/** Opens the emailed link: makes this browser's one-off key pair and files the request. */
export async function submitFullRecovery(token: string) {
  const pair = await newRecoveryKeyPair()
  const res = await api.recovery.fullVerify({ token, recipientPublicKey: pair.publicKeySpki })
  await secureStore.set(PENDING_KEY, {
    requestId: res.requestId,
    recoveryToken: res.recoveryToken,
    expiresAt: res.expiresAt,
    privateKey: pair.privateKey,
    createdAt: new Date().toISOString(),
  } satisfies PendingFullRecovery)
  return { requestId: res.requestId, expiresAt: res.expiresAt }
}

/** Is a full recovery waiting in this browser? (So /recover/full can resume after a reload.) */
export async function pendingFullRecovery(): Promise<{
  requestId: string
  expiresAt: string
  createdAt: string
} | null> {
  const p = await secureStore.get<PendingFullRecovery>(PENDING_KEY)
  if (!p) return null
  if (new Date(p.expiresAt).getTime() < Date.now()) {
    await secureStore.delete(PENDING_KEY)
    return null
  }
  return { requestId: p.requestId, expiresAt: p.expiresAt, createdAt: p.createdAt }
}

export type FullRecoveryCheck = {
  status: FullRecoveryStatus['status']
  /** The admin's reason when rejected. */
  reason: string | null
  expiresAt: string
}

let approved: { vaultKey: VaultKey; kdfParams: KdfParams; recoveryToken: string } | null = null

/** Poll this (every 15-30 seconds) while waiting for an admin. */
export async function checkFullRecovery(): Promise<FullRecoveryCheck> {
  const p = await secureStore.get<PendingFullRecovery>(PENDING_KEY)
  if (!p) return { status: 'expired', reason: null, expiresAt: new Date().toISOString() }
  let s: FullRecoveryStatus
  try {
    s = await api.recovery.fullStatus(p.recoveryToken)
  } catch (e) {
    if (isApiError(e, 'RECOVERY_EXPIRED')) {
      await secureStore.delete(PENDING_KEY)
      return { status: 'expired', reason: null, expiresAt: p.expiresAt }
    }
    throw e
  }
  if (s.status === 'approved' && s.rewrappedKey) {
    approved = {
      vaultKey: await openRewrappedKey(p.privateKey, s.rewrappedKey),
      kdfParams: s.kdfParams,
      recoveryToken: p.recoveryToken,
    }
  }
  if (s.status === 'rejected' || s.status === 'expired' || s.status === 'completed') {
    await secureStore.delete(PENDING_KEY)
  }
  return { status: s.status, reason: s.reason ?? null, expiresAt: s.expiresAt }
}

/** After approval: sets the new master password. Old devices are removed; register this one next. */
export async function completeFullRecovery(password: string): Promise<void> {
  if (!approved) {
    const check = await checkFullRecovery()
    if (check.status !== 'approved' || !approved)
      throw new Error('This recovery is not approved yet.')
  }
  const { vaultKey, kdfParams, recoveryToken } = approved!
  const { material, ...setup } = await passwordSetup(password, kdfParams, vaultKey)
  wipe(material.wrapKey)
  await api.recovery.fullComplete({ recoveryToken, ...setup })
  approved = null
  await secureStore.delete(PENDING_KEY)
  markEnrolling(null, vaultKey)
}

export async function abandonFullRecovery() {
  approved = null
  await secureStore.delete(PENDING_KEY)
}

// ---------- "This wasn't me" ----------

/** Signs the account out everywhere and tells IT (US-25). */
export const reportNotMe = (token: string) => api.security.notMe(token)

/** For pages that need to check an enrol session is still holding a key. */
export const hasVaultKey = () => {
  try {
    requireVaultKey()
    return true
  } catch {
    return false
  }
}
