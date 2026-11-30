/** Admin: the staff list and actions on one staff member. */
import { audit } from '../db'
import { endAllSessions, MockError, route } from '../kit'
import { A, AS, summary, details, find } from './admin-shared'

export const adminStaffHandlers = [
  // ---------- staff ----------
  route(
    'get',
    '/admin/users',
    ({ db, query }) => {
      const page = Math.max(1, Number(query.get('page') ?? 1) || 1)
      const pageSize = Math.min(Math.max(1, Number(query.get('pageSize') ?? 25) || 25), 100)
      const q = (query.get('q') ?? '').toLowerCase()
      const status = query.get('status')
      const rows = db.users
        .filter((u) => u.enrolled)
        .filter((u) => !q || u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))
        .map((u) => summary(db, u))
        .filter((u) => !status || u.status === status)
        .sort((a, b) => a.name.localeCompare(b.name))
      return {
        page,
        pageSize,
        total: rows.length,
        items: rows.slice((page - 1) * pageSize, page * pageSize),
      }
    },
    A,
  ),

  route('get', '/admin/users/:id', (ctx) => details(ctx.db, find(ctx)), A),

  route(
    'patch',
    '/admin/users/:id',
    (ctx) => {
      const { db, body } = ctx
      const active = body.active
      const role = body.role
      if (active === undefined && role === undefined)
        throw new MockError(400, 'NOTHING_TO_CHANGE', 'Send active and/or role.')
      if (active !== undefined && typeof active !== 'boolean')
        throw new MockError(400, 'VALIDATION', 'active must be true or false.')
      if (role !== undefined && role !== 'staff' && role !== 'admin')
        throw new MockError(400, 'VALIDATION', 'role must be staff or admin.')
      if (ctx.params.id === ctx.user.id)
        throw new MockError(
          403,
          'SELF_CHANGE',
          'You cannot disable yourself or change your own role.',
        )
      const user = find(ctx)
      if (active !== undefined && active !== user.active) {
        user.active = active
        if (!active) {
          const ended = endAllSessions(db, user.id)
          audit(db, 'admin.user_disabled', {
            userId: user.id,
            actorId: ctx.user.id,
            detail: { sessionsEnded: ended },
          })
        } else {
          audit(db, 'admin.user_enabled', { userId: user.id, actorId: ctx.user.id })
        }
      }
      if (role !== undefined && role !== user.role) {
        audit(db, 'admin.role_changed', {
          userId: user.id,
          actorId: ctx.user.id,
          detail: { from: user.role, to: role },
        })
        user.role = role
      }
      return details(db, user)
    },
    AS,
  ),

  route(
    'post',
    '/admin/users/:id/unlock',
    (ctx) => {
      const user = find(ctx)
      user.failedAttempts = 0
      user.lockedUntil = null
      audit(ctx.db, 'admin.user_unlocked', { userId: user.id, actorId: ctx.user.id })
      return details(ctx.db, user)
    },
    AS,
  ),

  route(
    'post',
    '/admin/users/:id/sessions/revoke',
    (ctx) => {
      const user = find(ctx)
      const ended = endAllSessions(ctx.db, user.id)
      audit(ctx.db, 'admin.sessions_revoked', {
        userId: user.id,
        actorId: ctx.user.id,
        detail: { ended },
      })
      return { ended }
    },
    AS,
  ),
]
