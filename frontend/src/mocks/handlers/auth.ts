/** Mirrors the backend's AuthController: two-step sign-in (password, then the emailed code). */
import { audit, nowIso } from '../db'
import {
  endAllSessions,
  invalidCredentials,
  KDF_DEFAULTS,
  normaliseEmail,
  replaceSession,
  route,
  startSession,
  str,
} from '../kit'
import { checkCode, codeFrom, sendCode } from '../otp'
import { assertNotLocked, failWith } from '../services'
import { fakeSalt, proof, userBrief, vaultUnlock } from './shared'

const PARTIAL = { session: ['partial' as const] }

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
    const sent = sendCode({ ...ctx, user, session }, 'signin')
    return { next: 'code', csrfToken: session.csrfToken, ...sent }
  }),

  route('post', '/auth/code/resend', (ctx) => sendCode(ctx, 'signin'), PARTIAL),

  route(
    'post',
    '/auth/code',
    (ctx) => {
      const { db, user } = ctx
      checkCode(ctx, 'signin', codeFrom(ctx.body), 'signin.otp_failed')
      user.lastLoginAt = nowIso()
      // Counts as a fresh step-up for 5 minutes.
      const full = replaceSession(ctx, 'full', { stepUp: true })
      audit(db, 'signin.completed', {
        userId: user.id,
        detail: { device: ctx.userAgent.slice(0, 120) },
      })
      return { csrfToken: full.csrfToken, user: userBrief(user), vault: vaultUnlock(user) }
    },
    PARTIAL,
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
    { session: ['partial', 'full'] },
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
    { session: ['partial', 'full'], status: 204 },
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
