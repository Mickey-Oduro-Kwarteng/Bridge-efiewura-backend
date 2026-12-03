/** Mirrors the backend's SignupController (US-01 to US-03). */
import { audit, isPast, minutesFromNow, randomToken, sendMail, uuid, type MockDb } from '../db'
import {
  EMAIL_LINK_MINUTES,
  maskEmail,
  MockError,
  normaliseEmail,
  route,
  startSession,
  str,
} from '../kit'
import { envelope, passwordSetup } from './shared'

const SAME_RESPONSE = {
  message: "If this email can be used, we've sent a confirmation link. It expires in 15 minutes.",
}

function inCooldown(db: MockDb, email: string, kind: string) {
  const sent = db.mails.filter((m) => m.to === email && m.kind === kind)
  const lastMinute = sent.filter((m) => Date.now() - new Date(m.at).getTime() < 60_000).length
  const lastDay = sent.filter((m) => Date.now() - new Date(m.at).getTime() < 86_400_000).length
  return lastMinute >= 1 || lastDay >= 5
}

function findUsable(db: MockDb, token: string) {
  const row = db.emailTokens.find((t) => t.token === token && t.purpose === 'signup')
  if (!row || row.used)
    throw new MockError(400, 'LINK_INVALID', 'This link is not valid. Start sign-up again.')
  if (isPast(row.expiresAt)) {
    throw new MockError(410, 'LINK_EXPIRED', 'This link has expired. We can send you a new one.', {
      email: row.email,
    })
  }
  return row
}

export { inCooldown }

export const signupHandlers = [
  route(
    'post',
    '/signup/start',
    ({ db, body, origin }) => {
      const email = normaliseEmail(str(body, 'email', { max: 254 }))
      const name = str(body, 'name', { max: 100 }).trim()
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
        throw new MockError(400, 'VALIDATION', 'email must be an email.')
      if (!db.settings.allowedEmailDomains.includes(email.split('@')[1])) {
        throw new MockError(400, 'EMAIL_DOMAIN', 'Use your TheBridge work email address.')
      }
      if (inCooldown(db, email, 'signup')) {
        audit(db, 'mail.cooldown', { detail: { email: maskEmail(email) } })
        return SAME_RESPONSE
      }
      const existing = db.users.find((u) => u.email === email)
      if (existing?.enrolled) {
        sendMail(db, {
          kind: 'signup',
          to: email,
          subject: 'Someone tried to sign up with your email',
          text: 'Someone started a Bridge Gatehouse sign-up with this email, but you already have an account. If this was you, sign in instead. If not, you can ignore this email.',
        })
        return SAME_RESPONSE
      }
      const token = randomToken()
      db.emailTokens.push({
        token,
        userId: null,
        email,
        name,
        purpose: 'signup',
        expiresAt: minutesFromNow(EMAIL_LINK_MINUTES),
        used: false,
      })
      sendMail(db, {
        kind: 'signup',
        to: email,
        subject: 'Confirm your email for Bridge Gatehouse',
        text: `Hi ${name},\n\nConfirm your email to finish setting up your Bridge Gatehouse vault:\n${origin}/signup/confirm?token=${token}\n\nThis link works once and expires in ${EMAIL_LINK_MINUTES} minutes.`,
      })
      audit(db, 'signup.started', { detail: { email: maskEmail(email) } })
      return SAME_RESPONSE
    },
    { status: 202 },
  ),

  route('post', '/signup/verify', ({ db, body }) => {
    const row = findUsable(db, str(body, 'token', { min: 20, max: 200 }))
    return {
      email: row.email,
      name: row.name,
      kdfParams: { algorithm: 'argon2id', memoryKiB: 65536, iterations: 3, parallelism: 1 },
    }
  }),

  route(
    'post',
    '/signup/complete',
    (ctx) => {
      const { db, body } = ctx
      const setup = passwordSetup(body)
      const wrappedKeyCompany =
        envelope(body, 'wrappedKeyCompany', { optional: true, max: 4096 }) || null
      if (db.companyKey && !wrappedKeyCompany) {
        throw new MockError(
          400,
          'COMPANY_COPY_REQUIRED',
          'Encrypt the vault key to the company recovery key from /config and send it as wrappedKeyCompany.',
        )
      }
      const row = findUsable(db, str(body, 'token', { min: 20, max: 200 }))
      row.used = true
      const existing = db.users.find((u) => u.email === row.email)
      if (existing?.enrolled)
        throw new MockError(
          409,
          'ACCOUNT_EXISTS',
          'This account is already set up. Sign in instead.',
        )
      if (existing) {
        // A sign-up that never finished Face ID set-up is replaced.
        db.users = db.users.filter((u) => u.id !== existing.id)
        db.passkeys = db.passkeys.filter((p) => p.userId !== existing.id)
        db.sessions = db.sessions.filter((s) => s.userId !== existing.id)
      }
      const user = {
        id: uuid(),
        email: row.email!,
        name: row.name ?? row.email!.split('@')[0],
        role: 'staff' as const,
        authProof: setup.authProof,
        kdfParams: setup.kdfParams,
        salt: setup.salt,
        wrappedKeyPw: setup.wrappedKeyPw,
        wrappedKeyCompany,
        active: true,
        enrolled: false,
        failedAttempts: 0,
        lockedUntil: null,
        recoveryFailedAttempts: 0,
        recoveryLockedUntil: null,
        vaultRevision: 0,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      }
      db.users.push(user)
      const session = startSession(ctx, user.id, 'enrol')
      audit(db, 'signup.completed', { userId: user.id })
      return {
        next: 'register_passkey',
        csrfToken: session.csrfToken,
        user: { id: user.id, email: user.email, name: user.name },
      }
    },
    { status: 201 },
  ),
]
