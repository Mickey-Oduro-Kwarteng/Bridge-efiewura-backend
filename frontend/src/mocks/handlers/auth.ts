/** Mirrors the backend's AuthController: two-step sign-in (password, then passkey). */
import { audit, nowIso } from '../db'
import {
  accountLocked,
  assertionLooksValid,
  consumeChallenge,
  credentialIdOf,
  endAllSessions,
  invalidCredentials,
  KDF_DEFAULTS,
  MockError,
  normaliseEmail,
  replaceSession,
  route,
  startSession,
  str,
} from '../kit'
import { assertNotLocked, failWith, recordFailure, resetLockout } from '../services'
import { authenticationOptions, fakeSalt, proof, userBrief, vaultUnlock } from './shared'

export const authHandlers = [
  route('post', '/auth/prelogin', async ({ db, body }) => {
    const email = normaliseEmail(str(body, 'email', { max: 254 }))
    const user = db.users.find((u) => u.email === email)
    if (user?.enrolled) return { salt: user.salt, kdfParams: user.kdfParams }
    return { salt: await fakeSalt(email), kdfParams: KDF_DEFAULTS }
  }),

  route('post', '/auth/password', (ctx) => {
    const { db, body } = ctx
    const email = normaliseEmail(str(body, 'email', { max: 254 }))
    const authProof = proof(body)
    const found = db.users.find((u) => u.email === email)
    // Unfinished sign-ups and disabled accounts look exactly like unknown emails.
    const user = found?.enrolled && found.active ? found : null
    assertNotLocked(db, 'signin', user, email)
    if (!user || user.authProof !== authProof) {
      if (user) audit(db, 'signin.password_failed', { userId: user.id })
      failWith(db, 'signin', user, email, invalidCredentials)
    }
    const session = startSession(ctx, user.id, 'partial')
    audit(db, 'signin.password_ok', { userId: user.id })
    return { next: 'passkey', csrfToken: session.csrfToken }
  }),

  route(
    'post',
    '/auth/passkey/options',
    ({ db, origin, user, session }) =>
      authenticationOptions(db, origin, 'signin', {
        passkeys: db.passkeys.filter((p) => p.userId === user.id),
        userId: user.id,
        sessionId: session.id,
      }),
    { session: ['partial'] },
  ),

  route(
    'post',
    '/auth/passkey',
    (ctx) => {
      const { db, body, user, session } = ctx
      assertNotLocked(db, 'signin', user, user.email)
      const challenge = consumeChallenge(db, body.response, 'signin')
      const credentialId = credentialIdOf(body.response)
      const passkey = db.passkeys.find(
        (p) => p.credentialId === credentialId && p.userId === user.id,
      )
      const valid =
        challenge &&
        passkey &&
        challenge.sessionId === session.id &&
        assertionLooksValid(body.response)
      if (!valid || !passkey) {
        audit(db, 'signin.passkey_failed', { userId: user.id })
        const lockedUntil = recordFailure(db, 'signin', user, user.email)
        if (lockedUntil) {
          db.sessions = db.sessions.filter((s) => s.id !== session.id)
          ctx.setCookie(null)
          throw accountLocked(lockedUntil)
        }
        throw new MockError(401, 'PASSKEY_FAILED', 'Face ID check failed. Try again.')
      }
      passkey.lastUsedAt = nowIso()
      resetLockout('signin', user)
      user.lastLoginAt = nowIso()
      const full = replaceSession(ctx, 'full', { stepUp: true })
      audit(db, 'signin.completed', { userId: user.id, detail: { device: passkey.deviceName } })
      return { csrfToken: full.csrfToken, user: userBrief(user), vault: vaultUnlock(user) }
    },
    { session: ['partial'] },
  ),

  route(
    'get',
    '/auth/session',
    ({ session, user }) => ({
      stage: session.stage,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      user: userBrief(user),
    }),
    { session: ['partial', 'enrol', 'full'] },
  ),

  route(
    'post',
    '/auth/logout',
    (ctx) => {
      ctx.db.sessions = ctx.db.sessions.filter((s) => s.id !== ctx.session.id)
      ctx.setCookie(null)
      audit(ctx.db, 'signout', { userId: ctx.user.id })
      return undefined
    },
    { session: ['partial', 'enrol', 'full'], status: 204 },
  ),

  route(
    'post',
    '/auth/logout-all',
    (ctx) => {
      const ended = endAllSessions(ctx.db, ctx.user.id)
      ctx.setCookie(null)
      audit(ctx.db, 'signout.everywhere', { userId: ctx.user.id, detail: { ended } })
      return { ended }
    },
    { session: ['full'] },
  ),
]
