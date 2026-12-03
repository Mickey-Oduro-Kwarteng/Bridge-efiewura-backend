/** Lockout and security-alert rules shared by the mock handlers (backend: LockoutService, AlertsService). */
import {
  audit,
  isFuture,
  minutesFromNow,
  randomToken,
  sendMail,
  type MockDb,
  type MUser,
} from './db'
import { accountLocked, MockError, RECOVERY_LOCKOUT } from './kit'

type Kind = 'signin' | 'recovery'

const rules = (db: MockDb, kind: Kind) =>
  kind === 'recovery'
    ? RECOVERY_LOCKOUT
    : { maxAttempts: db.settings.lockoutMaxAttempts, minutes: db.settings.lockoutMinutes }

const fields = (kind: Kind) =>
  kind === 'signin'
    ? ({ count: 'failedAttempts', until: 'lockedUntil' } as const)
    : ({ count: 'recoveryFailedAttempts', until: 'recoveryLockedUntil' } as const)

/** Call before checking a password or passkey. Throws ACCOUNT_LOCKED while locked. */
export function assertNotLocked(db: MockDb, kind: Kind, user: MUser | null, email: string) {
  if (!user) {
    const p = db.phantomLockouts[`${kind}:${email}`]
    if (p && p.until > Date.now()) throw accountLocked(new Date(p.until).toISOString())
    return
  }
  const f = fields(kind)
  if (isFuture(user[f.until])) throw accountLocked(user[f.until]!)
  if (user[f.until]) {
    user[f.until] = null
    user[f.count] = 0
  }
}

/** A failed check. Returns the lock end when this failure locks the account. */
export function recordFailure(
  db: MockDb,
  kind: Kind,
  user: MUser | null,
  email: string,
): string | null {
  const { maxAttempts, minutes } = rules(db, kind)
  if (!user) {
    const key = `${kind}:${email}`
    const p = db.phantomLockouts[key] ?? { count: 0, until: 0 }
    p.count += 1
    if (p.count >= maxAttempts) {
      p.until = Date.now() + minutes * 60_000
      p.count = 0
    }
    db.phantomLockouts[key] = p
    return p.until > Date.now() ? new Date(p.until).toISOString() : null
  }
  const f = fields(kind)
  user[f.count] += 1
  if (user[f.count] >= maxAttempts) {
    user[f.count] = 0
    user[f.until] = minutesFromNow(minutes)
    audit(db, kind === 'signin' ? 'account.locked' : 'recovery.locked', {
      userId: user.id,
      detail: { minutes },
    })
    return user[f.until]
  }
  return null
}

export function failWith(
  db: MockDb,
  kind: Kind,
  user: MUser | null,
  email: string,
  error: () => MockError,
): never {
  const lockedUntil = recordFailure(db, kind, user, email)
  throw lockedUntil ? accountLocked(lockedUntil) : error()
}

export function resetLockout(kind: Kind, user: MUser) {
  const f = fields(kind)
  user[f.count] = 0
  user[f.until] = null
}

// ---------- security alerts (SR-13) with a "This wasn't me" link ----------

export type AlertKind =
  'new_device' | 'device_removed' | 'password_changed' | 'recovery_completed' | 'recovery_requested'

const SUBJECTS: Record<AlertKind, string> = {
  new_device: 'A new device was added to your Bridge Gatehouse account',
  device_removed: 'A device was removed from your Bridge Gatehouse account',
  password_changed: 'Your Bridge Gatehouse master password was changed',
  recovery_completed: 'Your Bridge Gatehouse account was recovered',
  recovery_requested: 'A recovery of your Bridge Gatehouse account was requested',
}

export const IT_EMAIL = 'it@thebridge.com'

export function sendAlert(
  db: MockDb,
  origin: string,
  user: MUser,
  kind: AlertKind,
  ctx: { device?: string; extra?: string } = {},
) {
  const token = randomToken()
  db.emailTokens.push({
    token,
    userId: user.id,
    email: user.email,
    name: null,
    purpose: 'not_me',
    expiresAt: minutesFromNow(7 * 24 * 60),
    used: false,
  })
  const lines = [
    `Hi ${user.name},`,
    '',
    `${SUBJECTS[kind]}.`,
    `When: ${new Date().toUTCString()}`,
    'From IP: 127.0.0.1',
    ...(ctx.device ? [`Device: ${ctx.device}`] : []),
    ...(ctx.extra ? ['', ctx.extra] : []),
    '',
    'If this was you, you can ignore this email.',
    `If this wasn't you, press "This wasn't me" straight away. It signs you out everywhere and tells IT:`,
    `${origin}/security/not-me?token=${token}`,
    '(The link works once and expires in 7 days.)',
  ]
  sendMail(db, {
    kind: 'security_alert',
    to: user.email,
    subject: SUBJECTS[kind],
    text: lines.join('\n'),
  })
  if (kind === 'recovery_completed' || kind === 'recovery_requested') {
    sendMail(db, {
      kind: 'it_alert',
      to: IT_EMAIL,
      subject: `Gatehouse: ${SUBJECTS[kind].replace('your', 'an')}`,
      text: `${SUBJECTS[kind]} for ${user.email} from IP 127.0.0.1.${ctx.extra ? `\n${ctx.extra}` : ''}`,
    })
  }
}
