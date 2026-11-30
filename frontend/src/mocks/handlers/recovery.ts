/** Mirrors the backend's RecoveryController (US-22, US-23). Full recovery: recovery-full.ts. */
import { audit, isPast, minutesFromNow, nowIso, randomToken, sendMail, uuid } from '../db'
import {
  accountLocked,
  assertionLooksValid,
  consumeChallenge,
  credentialIdOf,
  EMAIL_LINK_MINUTES,
  endAllSessions,
  invalidCredentials,
  KDF_DEFAULTS,
  MockError,
  normaliseEmail,
  RECOVERY_TOKEN_MINUTES,
  route,
  startSession,
  str,
} from '../kit'
import { assertNotLocked, failWith, recordFailure, resetLockout, sendAlert } from '../services'
import { authenticationOptions, passwordSetup, proof, vaultUnlock } from './shared'
import { inCooldown } from './signup'
import { FAILED, clearLocks } from './recovery-shared'
import { fullRecoveryHandlers } from './recovery-full'

export const recoveryHandlers = [
  // ---------- forgot password, have a device (Face ID recovery) ----------
  route('post', '/recovery/passkey/options', ({ db, origin }) =>
    authenticationOptions(db, origin, 'recovery'),
  ),

  route('post', '/recovery/passkey/verify', ({ db, body }) => {
    const challenge = consumeChallenge(db, body.response, 'recovery')
    const passkey = db.passkeys.find((p) => p.credentialId === credentialIdOf(body.response))
    const user = passkey && db.users.find((u) => u.id === passkey.userId)
    if (!challenge || !passkey || !user?.active || !user.enrolled) throw FAILED()
    assertNotLocked(db, 'recovery', user, user.email)
    if (!assertionLooksValid(body.response)) {
      audit(db, 'recovery.passkey_failed', { userId: user.id })
      failWith(db, 'recovery', user, user.email, FAILED)
    }
    resetLockout('recovery', user)
    passkey.lastUsedAt = nowIso()
    const token = randomToken()
    db.recoveries.push({
      id: uuid(),
      userId: user.id,
      type: 'passkey',
      status: 'started',
      token,
      expiresAt: minutesFromNow(RECOVERY_TOKEN_MINUTES),
      ip: '127.0.0.1',
      recipientPublicKey: null,
      rewrappedKey: null,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      createdAt: nowIso(),
      completedAt: null,
    })
    audit(db, 'recovery.passkey_verified', {
      userId: user.id,
      detail: { device: passkey.deviceName },
    })
    return {
      recoveryToken: token,
      expiresInMinutes: RECOVERY_TOKEN_MINUTES,
      email: user.email,
      wrappedKeyPasskey: passkey.wrappedKeyPasskey,
      kdfParams: KDF_DEFAULTS,
    }
  }),

  route('post', '/recovery/complete', ({ db, body, origin }) => {
    const setup = passwordSetup(body)
    const token = str(body, 'recoveryToken', { min: 20, max: 200 })
    const request = db.recoveries.find(
      (r) => r.token === token && r.status === 'started' && r.type === 'passkey',
    )
    if (!request || isPast(request.expiresAt)) {
      throw new MockError(
        410,
        'RECOVERY_EXPIRED',
        'This recovery has expired. Start again with Face ID.',
      )
    }
    Object.assign(request, { status: 'completed', completedAt: nowIso(), token: null })
    const user = db.users.find((u) => u.id === request.userId)!
    Object.assign(user, {
      authProof: setup.authProof,
      kdfParams: setup.kdfParams,
      salt: setup.salt,
      wrappedKeyPw: setup.wrappedKeyPw,
    })
    clearLocks(user)
    const ended = endAllSessions(db, user.id)
    db.cookie = null
    audit(db, 'recovery.completed', {
      userId: user.id,
      detail: { type: 'passkey', sessionsEnded: ended },
    })
    sendAlert(db, origin, user, 'recovery_completed', {
      extra:
        'Your master password was reset with Face ID. All your other sessions were signed out.',
    })
    return { ok: true, next: 'sign_in' }
  }),

  // ---------- lost a device, know the password ----------
  route(
    'post',
    '/recovery/device/start',
    ({ db, body, origin }) => {
      const email = normaliseEmail(str(body, 'email', { max: 254 }))
      const same = {
        message: "If this email has an account, we've sent a link. It expires in 15 minutes.",
      }
      const user = db.users.find((u) => u.email === email)
      if (!user?.enrolled || !user.active || inCooldown(db, email, 'recovery_link')) return same
      const token = randomToken()
      db.emailTokens.push({
        token,
        userId: user.id,
        email,
        name: null,
        purpose: 'device_recovery',
        expiresAt: minutesFromNow(EMAIL_LINK_MINUTES),
        used: false,
      })
      sendMail(db, {
        kind: 'recovery_link',
        to: email,
        subject: 'Add a new device to Bridge Gatehouse',
        text: `Hi ${user.name},\n\nSomeone asked to add a new device to your vault because the old one was lost. If that was you, open this link and enter your master password:\n${origin}/recover/device?token=${token}\n\nThe link works once and expires in ${EMAIL_LINK_MINUTES} minutes. If this wasn't you, ignore this email: nothing changes without your master password.`,
      })
      audit(db, 'recovery.device_started', { userId: user.id })
      return same
    },
    { status: 202 },
  ),

  route('post', '/recovery/device/verify', (ctx) => {
    const { db, body } = ctx
    const token = str(body, 'token', { min: 20, max: 200 })
    const authProof = proof(body)
    const row = db.emailTokens.find((t) => t.token === token && t.purpose === 'device_recovery')
    if (!row || row.used || !row.userId)
      throw new MockError(400, 'LINK_INVALID', 'This link is not valid. Start again.')
    if (isPast(row.expiresAt))
      throw new MockError(410, 'LINK_EXPIRED', 'This link has expired. Start again.')
    const user = db.users.find((u) => u.id === row.userId)
    if (!user?.active || !user.enrolled)
      throw new MockError(400, 'LINK_INVALID', 'This link is not valid. Start again.')
    assertNotLocked(db, 'signin', user, user.email)
    if (user.authProof !== authProof) {
      audit(db, 'signin.password_failed', {
        userId: user.id,
        detail: { during: 'device_recovery' },
      })
      const lockedUntil = recordFailure(db, 'signin', user, user.email)
      throw lockedUntil ? accountLocked(lockedUntil) : invalidCredentials()
    }
    row.used = true
    db.recoveries.push({
      id: uuid(),
      userId: user.id,
      type: 'device',
      status: 'completed',
      token: null,
      expiresAt: null,
      ip: '127.0.0.1',
      recipientPublicKey: null,
      rewrappedKey: null,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      createdAt: nowIso(),
      completedAt: nowIso(),
    })
    const session = startSession(ctx, user.id, 'enrol')
    audit(db, 'recovery.device_verified', { userId: user.id })
    sendAlert(db, ctx.origin, user, 'recovery_completed', {
      extra: 'Your email link and master password were used to start adding a new device.',
    })
    return { next: 'register_passkey', csrfToken: session.csrfToken, vault: vaultUnlock(user) }
  }),

  ...fullRecoveryHandlers,
]
