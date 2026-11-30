/**
 * Gatehouse browser crypto. The server never sees the master password, the vault key or item
 * contents; it only gets proofs and ciphertext made here. This must match the backend's
 * reference exactly (test/helpers/client-crypto.ts and dev-test-page/gh-crypto.js):
 *
 *   masterKey = Argon2id(password, salt, kdfParams)          never leaves the browser
 *   authProof = HKDF-SHA256(masterKey, "gatehouse-auth")      base64, sent to the server
 *   wrapKey   = HKDF-SHA256(masterKey, "gatehouse-wrap")      never leaves the browser
 *   vaultKey  = 32 random bytes, made once at sign-up
 *   wrappedKeyPw      = seal(wrapKey, vaultKey)
 *   wrappedKeyPasskey = seal(HKDF(PRF output, "gatehouse-passkey-wrap"), vaultKey)
 *   wrappedKeyCompany = RSA-OAEP-SHA256(company public key, vaultKey), base64
 *   envelope  = "v1.<iv base64url>.<AES-256-GCM ciphertext+tag base64url>"
 */
import type { KdfParams, PasswordSetup } from '@/api/types'
import { argon2id } from './argon2'
import { b64, b64url, randomBytes, utf8, wipe, type Bytes } from './encoding'

const subtle = () => crypto.subtle

export type VaultKey = Bytes

/** A fresh vault key. Made once at sign-up; it never changes after that. */
export const newVaultKey = (): VaultKey => randomBytes(32)

export async function hkdf(keyBytes: Uint8Array, info: string): Promise<Bytes> {
  const key = await subtle().importKey('raw', keyBytes as Bytes, 'HKDF', false, ['deriveBits'])
  const bits = await subtle().deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: utf8.encode(info) },
    key,
    256,
  )
  return new Uint8Array(bits)
}

export type PasswordMaterial = {
  salt: string
  kdfParams: KdfParams
  /** base64, 32 bytes. What the server checks. */
  authProof: string
  /** Opens / makes wrappedKeyPw. Never sent anywhere. */
  wrapKey: Bytes
}

/**
 * Everything derived from a master password. Pass the account's salt to sign in;
 * leave it out to make a new one (sign-up, new password).
 */
export async function passwordMaterial(
  password: string,
  kdfParams: KdfParams,
  saltB64?: string,
): Promise<PasswordMaterial> {
  const salt = saltB64 ?? b64.encode(randomBytes(16))
  const master = await argon2id(password, b64.decode(salt), kdfParams)
  try {
    return {
      salt,
      kdfParams,
      authProof: b64.encode(await hkdf(master, 'gatehouse-auth')),
      wrapKey: await hkdf(master, 'gatehouse-wrap'),
    }
  } finally {
    wipe(master)
  }
}

/** AES-256-GCM, as a "v1.<iv>.<ciphertext+tag>" envelope. */
export async function seal(keyBytes: Uint8Array, plaintext: string | Uint8Array): Promise<string> {
  const iv = randomBytes(12)
  const key = await subtle().importKey('raw', keyBytes as Bytes, 'AES-GCM', false, ['encrypt'])
  const data = typeof plaintext === 'string' ? utf8.encode(plaintext) : (plaintext as Bytes)
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, data)
  return `v1.${b64url.encode(iv)}.${b64url.encode(ct)}`
}

export class EnvelopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EnvelopeError'
  }
}

/** Opens an envelope. Throws EnvelopeError for a wrong key or tampered data. */
export async function open(keyBytes: Uint8Array, envelope: string): Promise<Bytes> {
  const [version, iv, ct] = envelope.split('.')
  if (version !== 'v1' || !iv || !ct) throw new EnvelopeError('Unknown envelope format')
  const key = await subtle().importKey('raw', keyBytes as Bytes, 'AES-GCM', false, ['decrypt'])
  try {
    return new Uint8Array(
      await subtle().decrypt({ name: 'AES-GCM', iv: b64url.decode(iv) }, key, b64url.decode(ct)),
    )
  } catch {
    throw new EnvelopeError('Could not decrypt: wrong key or damaged data')
  }
}

export const openText = async (keyBytes: Uint8Array, envelope: string) =>
  utf8.decode(await open(keyBytes, envelope))

/** The body the server needs whenever a master password is set, with the vault key wrapped. */
export async function passwordSetup(
  password: string,
  kdfParams: KdfParams,
  vaultKey: VaultKey,
): Promise<PasswordSetup & { material: PasswordMaterial }> {
  const material = await passwordMaterial(password, kdfParams)
  return {
    salt: material.salt,
    kdfParams: material.kdfParams,
    authProof: material.authProof,
    wrappedKeyPw: await seal(material.wrapKey, vaultKey),
    material,
  }
}

// ---------- company recovery copy (SR-12) ----------

/** The vault key encrypted to the company recovery public key (PEM from GET /config). */
export async function companyWrap(publicKeyPem: string, vaultKey: VaultKey): Promise<string> {
  const body = publicKeyPem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const key = await subtle().importKey(
    'spki',
    b64.decode(body),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  )
  return b64.encode(await subtle().encrypt({ name: 'RSA-OAEP' }, key, vaultKey))
}

// ---------- passkey backup of the vault key (SR-10) ----------

/** The fixed PRF input every Gatehouse passkey is asked to evaluate. */
export async function prfSalt(): Promise<Bytes> {
  return new Uint8Array(await subtle().digest('SHA-256', utf8.encode('gatehouse-prf-v1')))
}

/** The key that wraps the vault key backup, from the passkey's PRF output. */
export const passkeyWrapKey = (prfOutput: ArrayBuffer | Uint8Array) =>
  hkdf(
    prfOutput instanceof Uint8Array ? prfOutput : new Uint8Array(prfOutput),
    'gatehouse-passkey-wrap',
  )

// ---------- full recovery: one-off RSA key pair (US-24) ----------

export type RecoveryKeyPair = {
  /** Non-extractable: it can decrypt, but its bytes can never be read, even by this page. */
  privateKey: CryptoKey
  /** base64 SPKI, sent with /recovery/full/verify. */
  publicKeySpki: string
}

export async function newRecoveryKeyPair(): Promise<RecoveryKeyPair> {
  const pair = await subtle().generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 3072,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    false,
    ['decrypt', 'encrypt'],
  )
  const spki = await subtle().exportKey('spki', pair.publicKey)
  return { privateKey: pair.privateKey, publicKeySpki: b64.encode(spki) }
}

/** Opens the vault key an admin's approval re-encrypted to our one-off key. */
export async function openRewrappedKey(
  privateKey: CryptoKey,
  rewrappedB64: string,
): Promise<VaultKey> {
  const bytes = await subtle().decrypt({ name: 'RSA-OAEP' }, privateKey, b64.decode(rewrappedB64))
  return new Uint8Array(bytes)
}
