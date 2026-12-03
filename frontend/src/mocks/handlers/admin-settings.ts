/** Admin: audit log and settings. */
import { audit } from '../db'
import { MockError, route } from '../kit'
import { A, AS, endOfDay } from './admin-shared'

export const adminSettingsHandlers = [
  // ---------- audit and settings ----------
  route(
    'get',
    '/admin/audit',
    ({ db, query }) => {
      const page = Math.max(1, Number(query.get('page') ?? 1) || 1)
      const pageSize = Math.min(Math.max(1, Number(query.get('pageSize') ?? 50) || 50), 200)
      const userId = query.get('userId')
      const event = query.get('event')
      const from = query.get('from')
      const to = query.get('to')
      const email = (id: string | null) =>
        id ? (db.users.find((u) => u.id === id)?.email ?? null) : null
      const rows = db.audit
        .filter((a) => !userId || a.userId === userId)
        .filter((a) => !event || a.event === event)
        .filter((a) => !from || new Date(a.createdAt) >= new Date(from))
        .filter((a) => !to || new Date(a.createdAt) < endOfDay(to))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      return {
        page,
        pageSize,
        total: rows.length,
        items: rows.slice((page - 1) * pageSize, page * pageSize).map((a) => ({
          id: a.id,
          event: a.event,
          createdAt: a.createdAt,
          ip: a.ip,
          detail: a.detail,
          userId: a.userId,
          userEmail: email(a.userId),
          actorId: a.actorId,
          actorEmail: email(a.actorId),
        })),
      }
    },
    A,
  ),

  route('get', '/admin/settings', ({ db }) => db.settings, A),

  route(
    'put',
    '/admin/settings',
    ({ db, body, user }) => {
      const s = db.settings
      const patch: Partial<typeof s> = {}
      const intIn = (
        k: 'idleTimeoutMinutes' | 'lockoutMaxAttempts' | 'lockoutMinutes',
        min: number,
        max: number,
      ) => {
        const v = body[k]
        if (v === undefined) return
        if (!Number.isInteger(v) || (v as number) < min || (v as number) > max)
          throw new MockError(400, 'VALIDATION', `${k} must be between ${min} and ${max}.`)
        patch[k] = v as number
      }
      if (body.allowedEmailDomains !== undefined) {
        const d = body.allowedEmailDomains
        if (
          !Array.isArray(d) ||
          d.length < 1 ||
          d.length > 10 ||
          !d.every((x) => typeof x === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x))
        ) {
          throw new MockError(
            400,
            'VALIDATION',
            'allowedEmailDomains must be 1 to 10 lower-case domains.',
          )
        }
        patch.allowedEmailDomains = d.map((x: string) => x.toLowerCase())
      }
      intIn('idleTimeoutMinutes', 1, 60)
      intIn('lockoutMaxAttempts', 3, 10)
      intIn('lockoutMinutes', 5, 60)
      const changed = (Object.keys(patch) as (keyof typeof s)[]).filter(
        (k) => JSON.stringify(patch[k]) !== JSON.stringify(s[k]),
      )
      if (changed.length) {
        audit(db, 'admin.settings_changed', {
          actorId: user.id,
          detail: Object.fromEntries(changed.map((k) => [k, { from: s[k], to: patch[k] }])),
        })
        db.settings = { ...s, ...patch }
      }
      return db.settings
    },
    AS,
  ),
]
