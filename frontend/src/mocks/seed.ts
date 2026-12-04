/**
 * First-run data for the mock backend. Two people can sign in straight away (the sign-in code
 * lands in the mock inbox: `gatehouseMock.code()`, or the "Fill in the code" button in dev builds):
 *
 *   ama.owusu@thebridge.com    Kente-Lantern-Harbour-42    staff
 *   kofi.mensah@thebridge.com  Baobab-Copper-Rainfall-17   admin
 *
 * Others exist only to fill the admin screens (disabled, locked, waiting for a recovery).
 */
import { b64, randomBytes } from '@/crypto/encoding'
import { companyWrap, newRecoveryKeyPair, newVaultKey, passwordSetup } from '@/crypto/gatehouse'
import { emptyDb, saveDb, uuid, type MockDb, type MUser } from './db'
import { KDF_DEFAULTS } from './core/constants'
import { SEED_ACCOUNTS } from './seed-data'
import { seedVault } from './seed-vault'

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

  // People who can sign in: real password material and vault items.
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
    const device = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0 Safari/537.36'

    await seedVault(db, user, vaultKey)
    db.audit.push(
      {
        id: uuid(),
        userId: user.id,
        actorId: null,
        event: 'signup.completed',
        detail: null,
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
        detail: { device },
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

  // Abena forgot her master password: a full recovery is waiting for an admin.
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
