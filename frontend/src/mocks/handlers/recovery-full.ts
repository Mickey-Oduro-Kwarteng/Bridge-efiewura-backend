/** Mirrors FullRecoveryController: lost the password and every device; an admin approves (US-24). */
import { audit, isPast, minutesFromNow, nowIso, randomToken, sendMail, uuid } from '../db'
import {
  EMAIL_LINK_MINUTES,
  endAllSessions,
  FULL_RECOVERY_HOURS,
  KDF_DEFAULTS,
  MockError,
  normaliseEmail,
  route,
  startSession,
  str,
} from '../kit'
import { sendAlert } from '../services'
import { passwordSetup } from './shared'
import { inCooldown } from './signup'
import { clearLocks, validRecipientKey } from './recovery-shared'

export const fullRecoveryHandlers = [
  // ---------- lost both: an admin approves ----------
  route(
    'post',
    '/recovery/full/start',
    ({ db, body, origin }) => {
      const email = normaliseEmail(str(body, 'email', { max: 254 }))
      const same = {
        message:
          "If this email has an account that can be recovered, we've sent a link. It expires in 15 minutes.",
      }
      if (!db.companyKey)
        throw new MockError(
          503,
          'RECOVERY_SERVICE_UNAVAILABLE',
          'Full recovery is not set up. Contact IT.',
        )
      const user = db.users.find((u) => u.email === email)
      if (
        !user?.enrolled ||
        !user.active ||
        !user.wrappedKeyCompany ||
        inCooldown(db, email, 'recovery_link')
      )
        return same
      const token = randomToken()
      db.emailTokens.push({
        token,
        userId: user.id,
        email,
        name: null,
        purpose: 'full_recovery',
        expiresAt: minutesFromNow(EMAIL_LINK_MINUTES),
        used: false,
      })
      sendMail(db, {
        kind: 'recovery_link',
        to: email,
        subject: 'Recover your Bridge Gatehouse vault',
        text: `Hi ${user.name},\n\nSomeone asked to recover your vault because the master password and every device were lost. If that was you, open this link on the device you will use from now on:\n${origin}/recover/full?token=${token}\n\nAn admin has to approve the request before you can continue. The link works once and expires in ${EMAIL_LINK_MINUTES} minutes. If this wasn't you, ignore this email and tell IT.`,
      })
      audit(db, 'recovery.full_started', { userId: user.id })
      return same
    },
    { status: 202 },
  ),

  route(
    'post',
    '/recovery/full/verify',
    async ({ db, body, origin }) => {
      let recipientPublicKey: string
      try {
        recipientPublicKey = await validRecipientKey(body.recipientPublicKey)
      } catch {
        throw new MockError(
          400,
          'BAD_PUBLIC_KEY',
          'The one-off key must be an RSA-OAEP public key of 2048 bits or more (SPKI, base64).',
        )
      }
      const token = str(body, 'token', { min: 20, max: 200 })
      const row = db.emailTokens.find((t) => t.token === token && t.purpose === 'full_recovery')
      if (!row || row.used || !row.userId)
        throw new MockError(400, 'LINK_INVALID', 'This link is not valid. Start again.')
      if (isPast(row.expiresAt))
        throw new MockError(410, 'LINK_EXPIRED', 'This link has expired. Start again.')
      row.used = true
      const user = db.users.find((u) => u.id === row.userId)!
      for (const r of db.recoveries) {
        if (r.userId === user.id && r.type === 'full' && r.status === 'pending_approval')
          Object.assign(r, { status: 'expired', token: null })
      }
      const recoveryToken = randomToken()
      const expiresAt = minutesFromNow(FULL_RECOVERY_HOURS * 60)
      const requestId = uuid()
      db.recoveries.push({
        id: requestId,
        userId: user.id,
        type: 'full',
        status: 'pending_approval',
        token: recoveryToken,
        expiresAt,
        ip: '127.0.0.1',
        recipientPublicKey,
        rewrappedKey: null,
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        createdAt: nowIso(),
        completedAt: null,
      })
      audit(db, 'recovery.full_requested', { userId: user.id, detail: { requestId } })
      sendAlert(db, origin, user, 'recovery_requested', {
        extra: 'An admin must approve it before anything changes.',
      })
      for (const admin of db.users.filter(
        (u) => u.role === 'admin' && u.active && u.enrolled && u.id !== user.id,
      )) {
        sendMail(db, {
          kind: 'admin_notice',
          to: admin.email,
          subject: 'Gatehouse: a full recovery needs your approval',
          text: `${user.name} (${user.email}) asked for a full recovery (password and all devices lost) from IP 127.0.0.1.\nCheck with them in person or by phone before approving: ${origin}/admin/recoveries\nThe request expires on ${new Date(expiresAt).toUTCString()}.`,
        })
      }
      return { requestId, recoveryToken, status: 'pending_approval', expiresAt }
    },
    { status: 201 },
  ),

  route('post', '/recovery/full/status', ({ db, body }) => {
    const token = str(body, 'recoveryToken', { min: 20, max: 200 })
    const r = db.recoveries.find((x) => x.token === token && x.type === 'full')
    if (!r || isPast(r.expiresAt))
      throw new MockError(
        410,
        'RECOVERY_EXPIRED',
        'This recovery request is not valid or has expired. Start again.',
      )
    return {
      status: r.status,
      reason: r.status === 'rejected' ? r.decisionReason : null,
      rewrappedKey: r.status === 'approved' ? r.rewrappedKey : null,
      kdfParams: KDF_DEFAULTS,
      expiresAt: r.expiresAt,
    }
  }),

  route('post', '/recovery/full/complete', (ctx) => {
    const { db, body } = ctx
    const setup = passwordSetup(body)
    const token = str(body, 'recoveryToken', { min: 20, max: 200 })
    const r = db.recoveries.find((x) => x.token === token && x.type === 'full')
    if (!r || r.status !== 'approved' || isPast(r.expiresAt)) {
      throw new MockError(409, 'NOT_APPROVED', 'This request is not approved (or has expired).')
    }
    Object.assign(r, {
      status: 'completed',
      completedAt: nowIso(),
      token: null,
      rewrappedKey: null,
    })
    const user = db.users.find((u) => u.id === r.userId)!
    Object.assign(user, {
      authProof: setup.authProof,
      kdfParams: setup.kdfParams,
      salt: setup.salt,
      wrappedKeyPw: setup.wrappedKeyPw,
    })
    clearLocks(user)
    // The old devices were lost: remove them.
    db.passkeys = db.passkeys.filter((p) => p.userId !== user.id)
    const ended = endAllSessions(db, user.id)
    const session = startSession(ctx, user.id, 'enrol')
    audit(db, 'recovery.completed', {
      userId: user.id,
      detail: { type: 'full', sessionsEnded: ended },
    })
    sendAlert(db, ctx.origin, user, 'recovery_completed', {
      extra:
        'Your vault was recovered with the company recovery key. Your old devices were removed.',
    })
    return { next: 'register_passkey', csrfToken: session.csrfToken }
  }),
]
