/**
 * The browser crypto must match the backend's reference (test/helpers/client-crypto.ts), which
 * uses Node's crypto. These tests check ours against node:crypto directly, so a mismatch in key
 * derivation, envelope format or RSA padding shows up here, not at integration.
 */
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  generateKeyPairSync,
  hkdfSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes as nodeRandomBytes,
} from 'node:crypto'
import { argon2id } from 'hash-wasm'
import { describe, expect, it } from 'vitest'
import { b64, b64url } from './encoding'
import {
  companyWrap,
  EnvelopeError,
  hkdf,
  newRecoveryKeyPair,
  newVaultKey,
  open,
  openRewrappedKey,
  openText,
  passkeyWrapKey,
  passwordMaterial,
  passwordSetup,
  prfSalt,
  seal,
} from './gatehouse'
import { decryptItem, encryptItem, matchesSearch } from './vault-item'

const KDF = { algorithm: 'argon2id' as const, memoryKiB: 65536, iterations: 3, parallelism: 1 }
const nodeHkdf = (key: Uint8Array, info: string) =>
  new Uint8Array(hkdfSync('sha256', key, Buffer.alloc(0), info, 32))

/** The reference seal from the backend's client-crypto.ts, verbatim in Node. */
function referenceSeal(key: Uint8Array, plaintext: Buffer | string): string {
  const iv = nodeRandomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv)
  const ct = Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()])
  return `v1.${iv.toString('base64url')}.${ct.toString('base64url')}`
}

function referenceOpen(key: Uint8Array, envelope: string): Buffer {
  const [, ivB64, ctB64] = envelope.split('.')
  const data = Buffer.from(ctB64, 'base64url')
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'))
  d.setAuthTag(data.subarray(data.length - 16))
  return Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()])
}

describe('encoding', () => {
  it('round-trips base64 and base64url like Node', () => {
    const bytes = nodeRandomBytes(57)
    expect(b64.encode(bytes)).toBe(bytes.toString('base64'))
    expect(b64url.encode(bytes)).toBe(bytes.toString('base64url'))
    expect(Buffer.from(b64url.decode(bytes.toString('base64url')))).toEqual(bytes)
  })
})

describe('key derivation', () => {
  it('HKDF matches node:crypto for the Gatehouse labels', async () => {
    const key = nodeRandomBytes(32)
    for (const info of ['gatehouse-auth', 'gatehouse-wrap', 'gatehouse-passkey-wrap']) {
      expect(await hkdf(key, info)).toEqual(nodeHkdf(key, info))
    }
  })

  it('passwordMaterial = Argon2id then HKDF, exactly as the reference', async () => {
    const salt = nodeRandomBytes(16).toString('base64')
    const password = 'correct horse battery staple'
    const mine = await passwordMaterial(password, KDF, salt)

    const master = await argon2id({
      password,
      salt: Buffer.from(salt, 'base64'),
      memorySize: 65536,
      iterations: 3,
      parallelism: 1,
      hashLength: 32,
      outputType: 'binary',
    })
    expect(mine.salt).toBe(salt)
    expect(mine.authProof).toBe(Buffer.from(nodeHkdf(master, 'gatehouse-auth')).toString('base64'))
    expect(mine.wrapKey).toEqual(nodeHkdf(master, 'gatehouse-wrap'))
    expect(Buffer.from(mine.authProof, 'base64')).toHaveLength(32)
  })

  it('makes a new 16-byte salt when none is given, and the same password gives a different proof', async () => {
    const a = await passwordMaterial('same password here', KDF)
    const b = await passwordMaterial('same password here', KDF)
    expect(b64.decode(a.salt)).toHaveLength(16)
    expect(a.salt).not.toBe(b.salt)
    expect(a.authProof).not.toBe(b.authProof)
  })
})

describe('envelopes (AES-256-GCM)', () => {
  it('Node can open what the browser seals, and the other way round', async () => {
    const key = newVaultKey()
    expect(referenceOpen(key, await seal(key, 'hello vault')).toString()).toBe('hello vault')
    expect(await openText(key, referenceSeal(key, 'from node'))).toBe('from node')
  })

  it('uses the v1.<iv>.<ciphertext+tag> format with a 12-byte IV', async () => {
    const env = await seal(newVaultKey(), 'x')
    const [v, iv, ct] = env.split('.')
    expect(v).toBe('v1')
    expect(b64url.decode(iv)).toHaveLength(12)
    expect(b64url.decode(ct)).toHaveLength(1 + 16)
  })

  it('refuses a wrong key or tampered data', async () => {
    const key = newVaultKey()
    const env = await seal(key, 'secret')
    await expect(open(newVaultKey(), env)).rejects.toBeInstanceOf(EnvelopeError)
    const [v, iv, ct] = env.split('.')
    const bytes = b64url.decode(ct)
    bytes[0] ^= 1
    await expect(open(key, `${v}.${iv}.${b64url.encode(bytes)}`)).rejects.toBeInstanceOf(
      EnvelopeError,
    )
    await expect(open(key, 'v2.a.b')).rejects.toBeInstanceOf(EnvelopeError)
  })

  it('wraps the vault key so that the same password opens it again', async () => {
    const vaultKey = newVaultKey()
    const setup = await passwordSetup('Kente-Lantern-Harbour-42', KDF, vaultKey)
    const again = await passwordMaterial('Kente-Lantern-Harbour-42', setup.kdfParams, setup.salt)
    expect(await open(again.wrapKey, setup.wrappedKeyPw)).toEqual(vaultKey)
    const wrong = await passwordMaterial('Kente-Lantern-Harbour-43', setup.kdfParams, setup.salt)
    await expect(open(wrong.wrapKey, setup.wrappedKeyPw)).rejects.toBeInstanceOf(EnvelopeError)
  })
})

describe('RSA-OAEP (company copy and full recovery)', () => {
  it('companyWrap can be opened by the recovery-key service (Node, OAEP SHA-256)', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString()
    const vaultKey = newVaultKey()
    const wrapped = await companyWrap(pem, vaultKey)
    const opened = privateDecrypt(
      { key: privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      Buffer.from(wrapped, 'base64'),
    )
    expect(new Uint8Array(opened)).toEqual(vaultKey)
  })

  it('the one-off key opens what the service re-encrypts to it', async () => {
    const pair = await newRecoveryKeyPair()
    const der = Buffer.from(pair.publicKeySpki, 'base64')
    const vaultKey = newVaultKey()
    const rewrapped = publicEncrypt(
      {
        key: der,
        format: 'der',
        type: 'spki',
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: 'sha256',
      },
      vaultKey,
    ).toString('base64')
    expect(await openRewrappedKey(pair.privateKey, rewrapped)).toEqual(vaultKey)
    expect(pair.privateKey.extractable).toBe(false)
  })
})

describe('passkey backup', () => {
  it('PRF salt is SHA-256("gatehouse-prf-v1")', async () => {
    expect(Buffer.from(await prfSalt())).toEqual(
      createHash('sha256').update('gatehouse-prf-v1').digest(),
    )
  })

  it('backup key is HKDF(prf output, "gatehouse-passkey-wrap")', async () => {
    const prf = nodeRandomBytes(32)
    expect(await passkeyWrapKey(prf)).toEqual(nodeHkdf(prf, 'gatehouse-passkey-wrap'))
  })
})

describe('vault items', () => {
  it('encrypts the agreed fields and reads older items with missing fields', async () => {
    const key = newVaultKey()
    const data = {
      site: 'AWS',
      url: 'https://aws.amazon.com',
      username: 'ama',
      password: 'p@ss',
      notes: '',
    }
    expect(await decryptItem(key, await encryptItem(key, data))).toEqual(data)
    // An item written by the backend's dev page (no url/notes).
    const old = referenceSeal(
      key,
      JSON.stringify({ site: 'Payroll', username: 'x', password: 'y' }),
    )
    expect(await decryptItem(key, old)).toEqual({
      site: 'Payroll',
      url: '',
      username: 'x',
      password: 'y',
      notes: '',
    })
  })

  it('search looks at site, address, username and notes, never the password', () => {
    const item = {
      site: 'Amazon Web Services',
      url: 'https://aws.amazon.com',
      username: 'ama',
      password: 'hunter2',
      notes: 'prod account',
    }
    expect(matchesSearch(item, 'aws')).toBe(true)
    expect(matchesSearch(item, 'PROD')).toBe(true)
    expect(matchesSearch(item, 'hunter')).toBe(false)
    expect(matchesSearch(item, '  ')).toBe(true)
  })
})
