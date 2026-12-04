/** Helpers several mock controllers share. */
import type { KdfParams } from '@/api/types'
import { b64, utf8 } from '@/crypto/encoding'
import type { MUser } from '../db'
import { KDF_DEFAULTS, MockError } from '../kit'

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
/** A stable fake salt for unknown emails, so /auth/prelogin reveals nothing. */
export async function fakeSalt(email: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(`mock-prelogin-salt:${email}`))
  return b64.encode(new Uint8Array(digest).slice(0, 16))
}
