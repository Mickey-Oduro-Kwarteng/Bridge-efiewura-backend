/** Sessions in the mock database, with the backend's expiry and idle rules. */
import type { SessionStage } from '@/api/types'
import { isPast, minutesFromNow, nowIso, type MockDb, type MSession, type MUser } from '../db'
import {
  EMAIL_LINK_MINUTES,
  FULL_SESSION_HOURS,
  MOCK_IP,
  PARTIAL_SESSION_MINUTES,
} from './constants'
import type { Ctx } from './context'
import { randomToken } from './random'

/** Finds the session in the "cookie", applying expiry and idle rules like SessionsService.resolve. */
export function resolveSession(db: MockDb): { session: MSession; user: MUser } | null {
  if (!db.cookie) return null
  const session = db.sessions.find((s) => s.token === db.cookie)
  const user = session && db.users.find((u) => u.id === session.userId)
  if (!session || !user) return null
  const idleMs = db.settings.idleTimeoutMinutes * 60_000
  const idle =
    session.stage === 'full' && Date.now() - new Date(session.lastSeenAt).getTime() > idleMs
  if (isPast(session.expiresAt) || idle || !user.active) {
    db.sessions = db.sessions.filter((s) => s.id !== session.id)
    return null
  }
  return { session, user }
}

export function startSession(
  ctx: Pick<Ctx, 'db' | 'userAgent' | 'setCookie'>,
  userId: string,
  stage: SessionStage,
  opts: { stepUp?: boolean } = {},
) {
  const token = randomToken()
  const session: MSession = {
    id: crypto.randomUUID(),
    token,
    userId,
    stage,
    csrfToken: randomToken(),
    ip: MOCK_IP,
    userAgent: ctx.userAgent,
    createdAt: nowIso(),
    lastSeenAt: nowIso(),
    stepUpAt: opts.stepUp ? nowIso() : null,
    expiresAt:
      stage === 'full'
        ? minutesFromNow(FULL_SESSION_HOURS * 60)
        : stage === 'enrol'
          ? minutesFromNow(EMAIL_LINK_MINUTES)
          : minutesFromNow(PARTIAL_SESSION_MINUTES),
  }
  ctx.db.sessions.push(session)
  ctx.setCookie(token)
  return session
}

/** Ends the old session and starts a new one at a new stage (new token, like the backend). */
export function replaceSession(ctx: Ctx, stage: SessionStage, opts: { stepUp?: boolean } = {}) {
  ctx.db.sessions = ctx.db.sessions.filter((s) => s.id !== ctx.session.id)
  return startSession(ctx, ctx.session.userId, stage, opts)
}

export function endAllSessions(db: MockDb, userId: string, exceptId?: string): number {
  const before = db.sessions.length
  db.sessions = db.sessions.filter((s) => s.userId !== userId || s.id === exceptId)
  return before - db.sessions.length
}
