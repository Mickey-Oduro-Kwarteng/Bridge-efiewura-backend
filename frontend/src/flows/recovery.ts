/**
 * Forgot the master password (full recovery, US-24): an admin approves, and this browser keeps a
 * one-off key meanwhile, so the admin never sees the vault.
 *
 *   await startFullRecovery(email)              // emails a link to /recover/full?token=
 *   await submitFullRecovery(token)             // makes the one-off key pair, request waits
 *   await checkFullRecovery()                   // poll: 'pending_approval' | 'approved' | 'rejected' | ...
 *   await completeFullRecovery(password)        // after approval: new password; every session ends
 *
 * Then the person signs in with the new password and an emailed code.
 */
import { api } from '@/api/endpoints'
import { isApiError } from '@/api/errors'
import type { FullRecoveryStatus, KdfParams } from '@/api/types'
import { wipe } from '@/crypto/encoding'
import {
  newRecoveryKeyPair,
  openRewrappedKey,
  passwordSetup,
  type VaultKey,
} from '@/crypto/gatehouse'
import { secureStore } from '@/lib/secure-store'
import { markSignedOut } from '@/session/session'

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

/** After approval: sets the new master password. Every session ends: sign in with it next. */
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
  wipe(vaultKey)
  await secureStore.delete(PENDING_KEY)
  markSignedOut('password-changed')
}

export async function abandonFullRecovery() {
  approved = null
  await secureStore.delete(PENDING_KEY)
}

// ---------- "This wasn't me" ----------

/** Signs the account out everywhere and tells IT (US-25). */
export const reportNotMe = (token: string) => api.security.notMe(token)
