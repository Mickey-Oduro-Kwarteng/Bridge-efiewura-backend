/** Helpers shared by the admin endpoints (staff summaries, recovery re-wrapping). */
import { b64 } from '@/crypto/encoding'
import { isFuture, isPast, type MockDb, type MUser } from '../db'
import { MockError, notFound, type Ctx } from '../kit'

export const A = { session: ['full' as const], admin: true }
export const AS = { ...A, stepUp: true }

export function summary(db: MockDb, u: MUser) {
  const locked = isFuture(u.lockedUntil)
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    status: !u.active ? 'disabled' : locked ? 'locked' : 'active',
    active: u.active,
    lockedUntil: locked ? u.lockedUntil : null,
    failedAttempts: u.failedAttempts,
    devices: db.passkeys.filter((p) => p.userId === u.id).length,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    activeSessions: db.sessions.filter(
      (s) => s.userId === u.id && s.stage === 'full' && !isPast(s.expiresAt),
    ).length,
  }
}

export function details(db: MockDb, u: MUser) {
  return {
    ...summary(db, u),
    devices: db.passkeys
      .filter((p) => p.userId === u.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((d) => ({
        id: d.id,
        deviceName: d.deviceName,
        createdAt: d.createdAt,
        lastUsedAt: d.lastUsedAt,
      })),
  }
}

export function find(ctx: Ctx): MUser {
  const user = ctx.db.users.find((u) => u.id === ctx.params.id && u.enrolled)
  if (!user) throw notFound('Staff member not found.')
  return user
}

export function pendingRecovery(ctx: Ctx) {
  const request = ctx.db.recoveries.find((r) => r.id === ctx.params.id && r.type === 'full')
  if (!request) throw notFound('Recovery request not found.')
  if (request.userId === ctx.user.id)
    throw new MockError(403, 'SELF_APPROVAL', 'Another admin must decide on your own recovery.')
  if (request.status !== 'pending_approval')
    throw new MockError(409, 'ALREADY_DECIDED', `This request is ${request.status}.`)
  if (isPast(request.expiresAt))
    throw new MockError(410, 'RECOVERY_EXPIRED', 'This request has expired.')
  const user = ctx.db.users.find((u) => u.id === request.userId)!
  if (!user.wrappedKeyCompany)
    throw new MockError(409, 'NO_COMPANY_KEY', 'This account has no company recovery copy.')
  return { request, user }
}

/** The mock "recovery-key service": company private key -> one-off public key. */
export async function rewrap(
  db: MockDb,
  wrappedKeyCompany: string,
  recipientSpki: string,
): Promise<string> {
  if (!db.companyKey)
    throw new MockError(
      503,
      'RECOVERY_SERVICE_UNAVAILABLE',
      'Full recovery is not set up. Contact IT.',
    )
  const priv = await crypto.subtle.importKey(
    'jwk',
    db.companyKey.privateKeyJwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt'],
  )
  const vaultKey = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    priv,
    b64.decode(wrappedKeyCompany),
  )
  const recipient = await crypto.subtle.importKey(
    'spki',
    b64.decode(recipientSpki),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt'],
  )
  return b64.encode(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, recipient, vaultKey))
}

export const endOfDay = (v: string) => {
  const d = new Date(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(d.getTime() + 86_400_000) : d
}
