/** Mirrors the backend's AccountController: profile, step-up, password, sessions, activity. */
import { audit, nowIso } from '../db'
import {
  accountLocked,
  endAllSessions,
  invalidCredentials,
  MockError,
  notFound,
  route,
  STEP_UP_MINUTES,
} from '../kit'
import { checkCode, codeFrom, sendCode } from '../otp'
import { assertNotLocked, recordFailure, sendAlert } from '../services'
import { envelope, passwordSetup, proof } from './shared'

/** What staff see in "My activity" (US-16). Same labels as the backend. */
export const ACTIVITY_LABELS: Record<string, string> = {
  'signin.completed': 'Signed in',
  'signin.password_failed': 'Wrong master password',
  'signin.otp_failed': 'Wrong sign-in code',
  'account.locked': 'Sign-in locked after failed attempts',
  'password.changed': 'Master password changed',
  'signout.everywhere': 'Signed out everywhere',
  'session.ended': 'Session ended',
  'recovery.completed': 'Account recovered',
  'recovery.full_requested': 'Full recovery requested',
  'recovery.full_approved': 'Full recovery approved by an admin',
  'recovery.full_rejected': 'Full recovery rejected by an admin',
  'security.not_me': "Reported 'This wasn't me'",
  'admin.user_disabled': 'Account disabled by an admin',
  'admin.user_enabled': 'Account enabled by an admin',
  'admin.user_unlocked': 'Unlocked by an admin',
  'admin.sessions_revoked': 'Signed out everywhere by an admin',
  'admin.role_changed': 'Role changed by an admin',
}

const S = { session: ['full' as const] }

export const accountHandlers = [
  route(
    'get',
    '/account',
    ({ db, user }) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
      needsCompanyCopy: !!db.companyKey && !user.wrappedKeyCompany,
    }),
    S,
  ),

  route('post', '/account/step-up/send', (ctx) => sendCode(ctx, 'step_up'), S),

  route(
    'post',
    '/account/step-up/verify',
    (ctx) => {
      checkCode(ctx, 'step_up', codeFrom(ctx.body), 'stepup.failed')
      ctx.session.stepUpAt = nowIso()
      audit(ctx.db, 'stepup.completed', { userId: ctx.user.id })
      return { ok: true, validForMinutes: STEP_UP_MINUTES }
    },
    S,
  ),

  route(
    'post',
    '/account/password',
    (ctx) => {
      const { db, body, user, session } = ctx
      const setup = passwordSetup(body)
      const current = proof(body, 'currentAuthProof')
      const wrappedKeyCompany =
        envelope(body, 'wrappedKeyCompany', { optional: true, max: 4096 }) || null
      if (db.companyKey && !user.wrappedKeyCompany && !wrappedKeyCompany) {
        throw new MockError(
          400,
          'COMPANY_COPY_REQUIRED',
          'Encrypt the vault key to the company recovery key from /config and send it as wrappedKeyCompany.',
        )
      }
      assertNotLocked(db, 'signin', user, user.email)
      if (user.authProof !== current) {
        const lockedUntil = recordFailure(db, 'signin', user, user.email)
        audit(db, 'signin.password_failed', {
          userId: user.id,
          detail: { during: 'password_change' },
        })
        if (lockedUntil) {
          db.sessions = db.sessions.filter((s) => s.id !== session.id)
          throw accountLocked(lockedUntil)
        }
        throw invalidCredentials()
      }
      Object.assign(user, {
        authProof: setup.authProof,
        kdfParams: setup.kdfParams,
        salt: setup.salt,
        wrappedKeyPw: setup.wrappedKeyPw,
        // Only fill a missing company copy; never replace one.
        ...(wrappedKeyCompany && !user.wrappedKeyCompany ? { wrappedKeyCompany } : {}),
      })
      const ended = endAllSessions(db, user.id, session.id)
      audit(db, 'password.changed', { userId: user.id, detail: { otherSessionsEnded: ended } })
      sendAlert(db, ctx.origin, user, 'password_changed')
      return { ok: true, otherSessionsEnded: ended }
    },
    { ...S, stepUp: true },
  ),

  route(
    'get',
    '/account/sessions',
    ({ db, user, session }) =>
      db.sessions
        .filter((s) => s.userId === user.id && s.stage === 'full')
        .sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt))
        .map((s) => ({
          id: s.id,
          current: s.id === session.id,
          createdAt: s.createdAt,
          lastSeenAt: s.lastSeenAt,
          ip: s.ip,
          userAgent: s.userAgent,
        })),
    S,
  ),

  route(
    'delete',
    '/account/sessions/:id',
    (ctx) => {
      const { db, user, session, params } = ctx
      const target = db.sessions.find((s) => s.id === params.id && s.userId === user.id)
      if (!target) throw notFound('Session not found.')
      db.sessions = db.sessions.filter((s) => s !== target)
      if (target.id === session.id) ctx.setCookie(null)
      audit(db, 'session.ended', { userId: user.id, detail: { current: target.id === session.id } })
      return { ended: true, current: target.id === session.id }
    },
    S,
  ),

  route(
    'get',
    '/account/activity',
    ({ db, user, query }) => {
      const page = Math.max(1, Number(query.get('page') ?? 1) || 1)
      const pageSize = Math.min(Math.max(1, Number(query.get('pageSize') ?? 50) || 50), 100)
      const rows = db.audit
        .filter((a) => a.userId === user.id && a.event in ACTIVITY_LABELS)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return {
        page,
        pageSize,
        total: rows.length,
        items: rows.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
          event: r.event,
          label: ACTIVITY_LABELS[r.event],
          at: r.createdAt,
          ip: r.ip,
          device: typeof r.detail?.device === 'string' ? r.detail.device : null,
          byAdmin: r.actorId !== null && r.actorId !== r.userId,
        })),
      }
    },
    S,
  ),
]
