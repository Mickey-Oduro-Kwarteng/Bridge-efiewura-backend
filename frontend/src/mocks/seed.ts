/**
 * First-run data for the mock backend. Two people can sign in straight away (their passkeys are
 * already on the mock "device"):
 *
 *   ama.owusu@thebridge.com    Kente-Lantern-Harbour-42    staff
 *   kofi.mensah@thebridge.com  Baobab-Copper-Rainfall-17   admin
 *
 * Others exist only to fill the admin screens (disabled, locked, waiting for a recovery).
 */
import { b64, randomBytes } from '@/crypto/encoding'
import {
  companyWrap,
  newRecoveryKeyPair,
  newVaultKey,
  passwordSetup,
  seal,
} from '@/crypto/gatehouse'
import { encryptItem } from '@/crypto/vault-item'
import { createMockCredential, mockBackupKey, mockCredentials } from '@/passkey/mock'
import { emptyDb, saveDb, uuid, type MockDb, type MUser } from './db'
import { KDF_DEFAULTS } from './core/constants'
import { SAMPLE_ITEMS, SEED_ACCOUNTS } from './seed-data'

export { SEED_ACCOUNTS }

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()

function baseUser(over: Partial<MUser> & Pick<MUser, 'email' | 'name'>): MUser {
  return {
    id: uuid(),
    role: 'staff',
    authProof: b64.encode(randomBytes(32)),
    kdfParams: { ...KDF_DEFAULTS },
    salt: b64.encode(randomBytes(16)),
    wrappedKeyPw: 'v1.placeholder.placeholder',
    wrappedKeyCompany: null,
    active: true,
    enrolled: true,
    failedAttempts: 0,
    lockedUntil: null,
    recoveryFailedAttempts: 0,
    recoveryLockedUntil: null,
    vaultRevision: 0,
    createdAt: daysAgo(90),
    lastLoginAt: daysAgo(1),
    ...over,
  }
}

async function makeCompanyKey() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt'],
  )
  const spki = b64.encode(await crypto.subtle.exportKey('spki', pair.publicKey))
  const pem = `-----BEGIN PUBLIC KEY-----\n${spki.match(/.{1,64}/g)!.join('\n')}\n-----END PUBLIC KEY-----\n`
  return { publicKeyPem: pem, privateKeyJwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }
}

export async function buildSeed(): Promise<MockDb> {
  const db = emptyDb()
  db.companyKey = await makeCompanyKey()
  mockCredentials.clear()

  // People who can sign in: real password material, a passkey on the mock device, vault items.
  for (const account of SEED_ACCOUNTS) {
    const vaultKey = newVaultKey()
    const setup = await passwordSetup(account.password, { ...KDF_DEFAULTS }, vaultKey)
    const user = baseUser({
      email: account.email,
      name: account.name,
      role: account.role,
      authProof: setup.authProof,
      salt: setup.salt,
      wrappedKeyPw: setup.wrappedKeyPw,
      wrappedKeyCompany: await companyWrap(db.companyKey.publicKeyPem, vaultKey),
    })
    db.users.push(user)

    const cred = createMockCredential({ id: user.id, name: user.email, displayName: user.name })
    mockCredentials.add(cred)
    db.passkeys.push({
      id: uuid(),
      userId: user.id,
      credentialId: cred.id,
      transports: ['internal', 'hybrid'],
      deviceName: account.role === 'admin' ? "Kofi's laptop" : "Ama's laptop",
      wrappedKeyPasskey: await seal(await mockBackupKey(cred), vaultKey),
      createdAt: daysAgo(90),
      lastUsedAt: daysAgo(1),
    })

    for (const [i, data] of SAMPLE_ITEMS.entries()) {
      user.vaultRevision += 1
      db.items.push({
        id: uuid(),
        userId: user.id,
        encryptedData: await encryptItem(vaultKey, data),
        revision: user.vaultRevision,
        deletedAt: null,
        purgedAt: null,
        createdAt: daysAgo(60 - i * 7),
        updatedAt: daysAgo(30 - i * 5),
      })
    }
    db.audit.push(
      {
        id: uuid(),
        userId: user.id,
        actorId: null,
        event: 'passkey.registered',
        detail: { device: db.passkeys.at(-1)!.deviceName },
        ip: '10.0.0.12',
        createdAt: daysAgo(90),
      },
      {
        id: uuid(),
        userId: user.id,
        actorId: null,
        event: 'signin.password_failed',
        detail: null,
        ip: '10.0.0.12',
        createdAt: daysAgo(3),
      },
      {
        id: uuid(),
        userId: user.id,
        actorId: null,
        event: 'signin.completed',
        detail: { device: db.passkeys.at(-1)!.deviceName },
        ip: '10.0.0.12',
        createdAt: daysAgo(1),
      },
    )
  }

  // People who only appear in the admin screens.
  const extra = [
    baseUser({
      email: 'efua.asante@thebridge.com',
      name: 'Efua Asante',
      active: false,
      lastLoginAt: daysAgo(40),
    }),
    baseUser({
      email: 'yaw.boateng@thebridge.com',
      name: 'Yaw Boateng',
      failedAttempts: 0,
      lockedUntil: new Date(Date.now() + 12 * 60_000).toISOString(),
    }),
    baseUser({ email: 'abena.darko@thebridge.com', name: 'Abena Darko', lastLoginAt: daysAgo(12) }),
  ]
  for (const u of extra) {
    u.wrappedKeyCompany = await companyWrap(db.companyKey.publicKeyPem, newVaultKey())
    db.users.push(u)
    db.passkeys.push({
      id: uuid(),
      userId: u.id,
      credentialId: b64.encode(randomBytes(16)),
      transports: ['internal'],
      deviceName: `${u.name.split(' ')[0]}'s phone`,
      wrappedKeyPasskey: 'v1.placeholder.placeholder',
      createdAt: daysAgo(80),
      lastUsedAt: u.lastLoginAt,
    })
  }
  const kofi = db.users.find((u) => u.role === 'admin')!
  db.audit.push(
    {
      id: uuid(),
      userId: extra[0].id,
      actorId: kofi.id,
      event: 'admin.user_disabled',
      detail: { sessionsEnded: 1 },
      ip: '10.0.0.5',
      createdAt: daysAgo(5),
    },
    {
      id: uuid(),
      userId: extra[1].id,
      actorId: null,
      event: 'account.locked',
      detail: { minutes: 15 },
      ip: '41.66.12.9',
      createdAt: new Date(Date.now() - 3 * 60_000).toISOString(),
    },
  )

  // Abena lost her password and every device: a full recovery is waiting for an admin.
  const oneOff = await newRecoveryKeyPair()
  db.recoveries.push({
    id: uuid(),
    userId: extra[2].id,
    type: 'full',
    status: 'pending_approval',
    token: null, // her browser holds it; nobody can finish this one from here
    expiresAt: new Date(Date.now() + 40 * 3_600_000).toISOString(),
    ip: '41.66.12.30',
    recipientPublicKey: oneOff.publicKeySpki,
    rewrappedKey: null,
    decidedBy: null,
    decidedAt: null,
    decisionReason: null,
    createdAt: new Date(Date.now() - 8 * 3_600_000).toISOString(),
    completedAt: null,
  })
  db.audit.push({
    id: uuid(),
    userId: extra[2].id,
    actorId: null,
    event: 'recovery.full_requested',
    detail: null,
    ip: '41.66.12.30',
    createdAt: new Date(Date.now() - 8 * 3_600_000).toISOString(),
  })

  return db
}

let seeding: Promise<MockDb> | null = null

/** Returns the database, building and saving the seed on first use (only once, even if called in parallel). */
export async function ensureSeeded(db: MockDb | null): Promise<MockDb> {
  if (db) return db
  seeding ??= buildSeed().then((seed) => {
    saveDb(seed)
    console.info(
      '[mock api] Seeded. Sign in as:\n' +
        SEED_ACCOUNTS.map((a) => `  ${a.email}  ${a.password}  (${a.role})`).join('\n'),
    )
    return seed
  })
  const seed = await seeding
  seeding = null
  return seed
}
