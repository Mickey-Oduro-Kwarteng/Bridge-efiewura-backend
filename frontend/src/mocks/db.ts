/**
 * The mock backend's database: plain objects kept in localStorage, so data survives reloads
 * and is shared between tabs (like the real server). Reset it with `gatehouseMock.reset()`
 * in the browser console.
 *
 * Shapes follow the backend's entities (src/entities/index.ts in the backend repo).
 */
import type { KdfParams, Role, SessionStage } from '@/api/types'
import { localStore } from '@/lib/local-store'

export const DB_KEY = 'gh-mock:db'
export const DB_VERSION = 1

export type MUser = {
  id: string
  email: string
  name: string
  role: Role
  /** The real server stores an Argon2id hash of the proof; the mock just keeps the proof. */
  authProof: string
  kdfParams: KdfParams
  salt: string
  wrappedKeyPw: string
  wrappedKeyCompany: string | null
  active: boolean
  enrolled: boolean
  failedAttempts: number
  lockedUntil: string | null
  recoveryFailedAttempts: number
  recoveryLockedUntil: string | null
  vaultRevision: number
  createdAt: string
  lastLoginAt: string | null
}

export type MPasskey = {
  id: string
  userId: string
  credentialId: string
  transports: string[]
  deviceName: string
  wrappedKeyPasskey: string
  createdAt: string
  lastUsedAt: string | null
}

export type MSession = {
  id: string
  /** What the real server keeps in the HttpOnly cookie. */
  token: string
  userId: string
  stage: SessionStage
  csrfToken: string
  ip: string
  userAgent: string
  createdAt: string
  lastSeenAt: string
  stepUpAt: string | null
  expiresAt: string
}

export type MItem = {
  id: string
  userId: string
  encryptedData: string
  revision: number
  deletedAt: string | null
  purgedAt: string | null
  createdAt: string
  updatedAt: string
}

export type MEmailToken = {
  token: string
  userId: string | null
  email: string | null
  name: string | null
  purpose: 'signup' | 'device_recovery' | 'full_recovery' | 'not_me'
  expiresAt: string
  used: boolean
}

export type MChallenge = {
  challenge: string
  userId: string | null
  sessionId: string | null
  purpose: 'register' | 'signin' | 'recovery' | 'step_up'
  expiresAt: string
}

export type MRecovery = {
  id: string
  userId: string
  type: 'passkey' | 'device' | 'full'
  status: 'started' | 'pending_approval' | 'approved' | 'rejected' | 'completed' | 'expired'
  token: string | null
  expiresAt: string | null
  ip: string
  recipientPublicKey: string | null
  rewrappedKey: string | null
  decidedBy: string | null
  decidedAt: string | null
  decisionReason: string | null
  createdAt: string
  completedAt: string | null
}

export type MAudit = {
  id: string
  userId: string | null
  actorId: string | null
  event: string
  detail: Record<string, unknown> | null
  ip: string
  createdAt: string
}

export type MMail = { to: string; subject: string; text: string; kind: string; at: string }

export type MSettings = {
  allowedEmailDomains: string[]
  idleTimeoutMinutes: number
  lockoutMaxAttempts: number
  lockoutMinutes: number
}

export type MockDb = {
  version: number
  /** The session token in the "cookie" of this browser. */
  cookie: string | null
  users: MUser[]
  passkeys: MPasskey[]
  sessions: MSession[]
  items: MItem[]
  emailTokens: MEmailToken[]
  challenges: MChallenge[]
  recoveries: MRecovery[]
  audit: MAudit[]
  mails: MMail[]
  settings: MSettings
  /** Failures for emails with no account, so they lock like real ones. */
  phantomLockouts: Record<string, { count: number; until: number }>
  /** The mock "recovery-key service": the company key pair (the real server never has the private half). */
  companyKey: { publicKeyPem: string; privateKeyJwk: JsonWebKey } | null
}

export const emptyDb = (): MockDb => ({
  version: DB_VERSION,
  cookie: null,
  users: [],
  passkeys: [],
  sessions: [],
  items: [],
  emailTokens: [],
  challenges: [],
  recoveries: [],
  audit: [],
  mails: [],
  settings: {
    allowedEmailDomains: ['thebridge.com'],
    idleTimeoutMinutes: 10,
    lockoutMaxAttempts: 5,
    lockoutMinutes: 15,
  },
  phantomLockouts: {},
  companyKey: null,
})

export function loadDb(): MockDb | null {
  const db = localStore.read<MockDb>(DB_KEY)
  return db && db.version === DB_VERSION ? db : null
}

export function saveDb(db: MockDb) {
  localStore.write(DB_KEY, db)
}

// ---------- helpers used by the handlers ----------

export const uuid = () => crypto.randomUUID()
export const nowIso = () => new Date().toISOString()
export const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString()
export const isPast = (iso: string | null) => !!iso && new Date(iso).getTime() < Date.now()
export const isFuture = (iso: string | null) => !!iso && new Date(iso).getTime() > Date.now()

/** Same shape as the server's random tokens (base64url, 32 bytes). */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function audit(
  db: MockDb,
  event: string,
  opts: {
    userId?: string | null
    actorId?: string | null
    ip?: string
    detail?: Record<string, unknown>
  } = {},
) {
  db.audit.push({
    id: uuid(),
    userId: opts.userId ?? null,
    actorId: opts.actorId ?? null,
    event,
    detail: opts.detail ?? null,
    ip: opts.ip ?? '127.0.0.1',
    createdAt: nowIso(),
  })
}

export function sendMail(db: MockDb, mail: Omit<MMail, 'at'>) {
  db.mails.push({ ...mail, at: nowIso() })
  if (db.mails.length > 50) db.mails.splice(0, db.mails.length - 50)
  // Handy while developing: the link is right there in the console.
  console.info(`[mock mail] to ${mail.to}: ${mail.subject}\n${mail.text}`)
}
