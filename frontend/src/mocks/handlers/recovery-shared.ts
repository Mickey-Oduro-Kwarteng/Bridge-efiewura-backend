/** Helpers shared by the recovery endpoints. */
import { b64 } from '@/crypto/encoding'
import { type MockDb } from '../db'
import { MockError } from '../kit'

export const FAILED = () =>
  new MockError(
    401,
    'RECOVERY_FAILED',
    'Face ID check failed. Try again or use another recovery option.',
  )

export function clearLocks(user: MockDb['users'][number]) {
  Object.assign(user, {
    failedAttempts: 0,
    lockedUntil: null,
    recoveryFailedAttempts: 0,
    recoveryLockedUntil: null,
  })
}

export async function validRecipientKey(spkiB64: unknown): Promise<string> {
  if (typeof spkiB64 !== 'string' || spkiB64.length < 300 || spkiB64.length > 2000)
    throw new Error('bad')
  const key = await crypto.subtle.importKey(
    'spki',
    b64.decode(spkiB64),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt'],
  )
  const bits = (key.algorithm as RsaHashedKeyAlgorithm).modulusLength
  if (bits < 2048) throw new Error('too small')
  return spkiB64
}
