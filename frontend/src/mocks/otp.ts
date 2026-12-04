/**
 * Emailed one-time codes, like the backend's OtpService: the second step of sign-in and the fresh
 * check before sensitive actions. A code is 6 digits, works once, only for the session and purpose
 * it was sent for, for 10 minutes, and dies after 5 wrong tries. Wrong codes count toward the
 * sign-in lockout; when it locks, the session ends too.
 */
import { audit, isPast, minutesFromNow, nowIso, sendMail, uuid, type MOtp } from './db'
import { accountLocked, maskEmail, MockError, OTP, str, type Ctx } from './kit'
import { assertNotLocked, notMeLink, recordFailure, resetLockout } from './services'

type Purpose = MOtp['purpose']
type Who = Pick<Ctx, 'db' | 'origin' | 'userAgent' | 'user' | 'session'>

const TEXT: Record<Purpose, { subject: string; what: string }> = {
  signin: { subject: 'Your Bridge Gatehouse sign-in code', what: 'finish signing in' },
  step_up: {
    subject: 'Your Bridge Gatehouse confirmation code',
    what: 'confirm a sensitive change (password, admin action)',
  },
}

/** Used successfully. Replaced codes and codes killed by wrong tries have attempts = maxTries. */
const wasUsed = (c: MOtp) => !!c.usedAt && c.attempts < OTP.maxTries

/** Emails a new code and cancels any earlier one for this session and purpose. */
export function sendCode({ db, origin, userAgent, user, session }: Who, purpose: Purpose) {
  const hourAgo = Date.now() - 3_600_000
  db.otpCodes = db.otpCodes.filter((c) => Date.now() - Date.parse(c.createdAt) < 86_400_000)
  const recent = db.otpCodes
    .filter((c) => c.sessionId === session.id && c.purpose === purpose)
    .filter((c) => Date.parse(c.createdAt) > hourAgo && !wasUsed(c))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const waited = recent[0] ? (Date.now() - Date.parse(recent[0].createdAt)) / 1000 : Infinity
  if (waited < OTP.resendSeconds) {
    throw new MockError(
      429,
      'OTP_COOLDOWN',
      'A code was just sent. Wait a moment before asking for another.',
      { retryAfterSeconds: Math.ceil(OTP.resendSeconds - waited) },
    )
  }
  if (recent.length >= OTP.maxSendsPerHour) {
    throw new MockError(
      429,
      'OTP_LIMIT',
      purpose === 'signin'
        ? 'Too many codes sent. Sign in again later.'
        : 'Too many codes sent. Try again later.',
    )
  }

  for (const c of db.otpCodes) {
    if (c.sessionId === session.id && c.purpose === purpose && !c.usedAt)
      Object.assign(c, { usedAt: nowIso(), attempts: OTP.maxTries })
  }
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
  db.otpCodes.push({
    id: uuid(),
    userId: user.id,
    sessionId: session.id,
    purpose,
    code,
    attempts: 0,
    usedAt: null,
    expiresAt: minutesFromNow(OTP.minutes),
    createdAt: nowIso(),
  })
  sendMail(db, {
    kind: 'otp',
    to: user.email,
    subject: TEXT[purpose].subject,
    text: [
      `Hi ${user.name},`,
      '',
      `Your code to ${TEXT[purpose].what} is:`,
      '',
      `    ${code}`,
      '',
      `It works once and expires in ${OTP.minutes} minutes. Never share it: Bridge staff and IT will never ask for it.`,
      `Requested from IP 127.0.0.1 (${userAgent.slice(0, 120)}).`,
      '',
      'If this wasn\'t you, someone knows your master password. Press "This wasn\'t me" to sign out everywhere and tell IT, then change your password:',
      notMeLink(db, origin, user),
    ].join('\n'),
  })
  audit(db, purpose === 'signin' ? 'signin.otp_sent' : 'stepup.otp_sent', { userId: user.id })
  return {
    sentTo: maskEmail(user.email),
    expiresInMinutes: OTP.minutes,
    resendAfterSeconds: OTP.resendSeconds,
  }
}

/** The `code` field: 6 digits, or 400 like the backend's validation. */
export function codeFrom(body: Record<string, unknown>): string {
  const code = str(body, 'code', { max: 20 })
  if (!/^\d{6}$/.test(code)) throw new MockError(400, 'VALIDATION', 'code must be 6 digits')
  return code
}

/** Checks a code. Throws OTP_EXPIRED, OTP_INVALID, or ACCOUNT_LOCKED after ending the session. */
export function checkCode(ctx: Ctx, purpose: Purpose, code: string, failedEvent: string) {
  const { db, user, session } = ctx
  assertNotLocked(db, 'signin', user, user.email)
  const live = db.otpCodes
    .filter((c) => c.sessionId === session.id && c.purpose === purpose && !c.usedAt)
    .filter((c) => !isPast(c.expiresAt))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
  if (!live) {
    throw new MockError(
      410,
      'OTP_EXPIRED',
      'This code has expired or was replaced. Ask for a new one.',
    )
  }
  if (live.code !== code) {
    live.attempts += 1
    if (live.attempts >= OTP.maxTries) live.usedAt = nowIso()
    audit(db, failedEvent, { userId: user.id })
    const lockedUntil = recordFailure(db, 'signin', user, user.email)
    if (lockedUntil) {
      db.sessions = db.sessions.filter((s) => s.id !== session.id)
      ctx.setCookie(null)
      throw accountLocked(lockedUntil)
    }
    throw new MockError(
      401,
      'OTP_INVALID',
      'That code is not right. Check the email and try again.',
      {
        triesLeft: Math.max(0, OTP.maxTries - live.attempts),
      },
    )
  }
  live.usedAt = nowIso()
  resetLockout('signin', user)
}
