/** Helpers several mock controllers share. */
import type { KdfParams } from '@/api/types'
import { b64, b64url, utf8 } from '@/crypto/encoding'
import type { MockDb, MPasskey, MUser } from '../db'
import { KDF_DEFAULTS, MockError, storeChallenge } from '../kit'

export const rpIdFor = (origin: string) => new URL(origin).hostname

/** Same shape @simplewebauthn/server's generateAuthenticationOptions returns. */
export function authenticationOptions(
  db: MockDb,
  origin: string,
  purpose: 'signin' | 'recovery' | 'step_up',
  opts: { passkeys?: MPasskey[]; userId?: string; sessionId?: string } = {},
) {
  return {
    rpId: rpIdFor(origin),
    challenge: storeChallenge(db, purpose, opts),
    allowCredentials: (opts.passkeys ?? []).map((p) => ({
      id: p.credentialId,
      type: 'public-key' as const,
      transports: Array.from(new Set([...p.transports, 'hybrid'])),
    })),
    timeout: 60_000,
    userVerification: 'required' as const,
  }
}

/** Same shape @simplewebauthn/server's generateRegistrationOptions returns. */
export function registrationOptions(
  db: MockDb,
  origin: string,
  user: MUser,
  existing: MPasskey[],
  sessionId: string,
) {
  return {
    challenge: storeChallenge(db, 'register', { userId: user.id, sessionId }),
    rp: { name: 'Bridge Gatehouse', id: rpIdFor(origin) },
    user: { id: b64url.encode(utf8.encode(user.id)), name: user.email, displayName: user.name },
    pubKeyCredParams: [
      { alg: -8, type: 'public-key' as const },
      { alg: -7, type: 'public-key' as const },
      { alg: -257, type: 'public-key' as const },
    ],
    timeout: 60_000,
    attestation: 'none' as const,
    excludeCredentials: existing.map((p) => ({
      id: p.credentialId,
      type: 'public-key' as const,
      transports: p.transports,
    })),
    authenticatorSelection: {
      residentKey: 'required' as const,
      userVerification: 'required' as const,
      requireResidentKey: true,
    },
    extensions: { credProps: true, prf: {} },
    hints: [],
  }
}

const B64 = /^[A-Za-z0-9+/]+={0,2}$/
const ENVELOPE = /^[A-Za-z0-9+/=_.:-]+$/

/** A 32-byte proof as base64, or 400 BAD_PROOF / VALIDATION like the backend. */
export function proof(body: Record<string, unknown>, key = 'authProof'): string {
  const v = body[key]
  if (typeof v !== 'string' || !B64.test(v) || v.length !== 44) {
    throw new MockError(400, 'VALIDATION', `${key} must be 44 characters of base64.`)
  }
  if (b64.decode(v).length !== 32)
    throw new MockError(400, 'BAD_PROOF', 'Password proof must be 32 bytes, base64.')
  return v
}

export function envelope(
  body: Record<string, unknown>,
  key: string,
  opts: { optional?: boolean; max?: number } = {},
): string {
  const v = body[key]
  if (v === undefined && opts.optional) return ''
  if (
    typeof v !== 'string' ||
    !ENVELOPE.test(v) ||
    v.length < 16 ||
    v.length > (opts.max ?? 2048)
  ) {
    throw new MockError(400, 'VALIDATION', `${key} is missing or not valid.`)
  }
  return v
}

/** PasswordService.assertKdfParams: never weaker than the defaults. */
export function kdfParams(body: Record<string, unknown>): KdfParams {
  const p = body.kdfParams as Partial<KdfParams> | undefined
  const d = KDF_DEFAULTS
  const ok =
    p?.algorithm === 'argon2id' &&
    Number.isInteger(p.memoryKiB) &&
    p.memoryKiB! >= d.memoryKiB &&
    p.memoryKiB! <= 1_048_576 &&
    Number.isInteger(p.iterations) &&
    p.iterations! >= d.iterations &&
    p.iterations! <= 20 &&
    Number.isInteger(p.parallelism) &&
    p.parallelism! >= 1 &&
    p.parallelism! <= 8
  if (!ok)
    throw new MockError(400, 'KDF_PARAMS', 'Key derivation settings are below the agreed minimum.')
  return {
    algorithm: 'argon2id',
    memoryKiB: p.memoryKiB!,
    iterations: p.iterations!,
    parallelism: p.parallelism!,
  }
}

/** salt + kdfParams + authProof + wrappedKeyPw, validated. */
export function passwordSetup(body: Record<string, unknown>) {
  const salt = body.salt
  if (typeof salt !== 'string' || !B64.test(salt) || salt.length < 22 || salt.length > 64) {
    throw new MockError(400, 'VALIDATION', 'salt is missing or not valid.')
  }
  return {
    kdfParams: kdfParams(body),
    salt,
    authProof: proof(body),
    wrappedKeyPw: envelope(body, 'wrappedKeyPw'),
  }
}

export const userBrief = (u: MUser) => ({ id: u.id, email: u.email, name: u.name, role: u.role })
export const vaultUnlock = (u: MUser) => ({
  wrappedKeyPw: u.wrappedKeyPw,
  salt: u.salt,
  kdfParams: u.kdfParams,
})
export const passkeyDto = (p: MPasskey) => ({
  id: p.id,
  deviceName: p.deviceName,
  createdAt: p.createdAt,
  lastUsedAt: p.lastUsedAt,
})

/** A stable fake salt for unknown emails, so /auth/prelogin reveals nothing. */
export async function fakeSalt(email: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(`mock-prelogin-salt:${email}`))
  return b64.encode(new Uint8Array(digest).slice(0, 16))
}
